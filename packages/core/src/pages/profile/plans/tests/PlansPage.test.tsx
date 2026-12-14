/**
 * PlansPage (profile) — picking a plan before paying. Plan lengths are in days.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SubscriptionPlanDto } from '@workspace/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PlansPage from '../PlansPage';

const { phCapture, navigate, warmWhopCheckout, platform, payment } = vi.hoisted(() => ({
  phCapture: vi.fn(),
  navigate: vi.fn(),
  warmWhopCheckout: vi.fn(),
  platform: { type: 'web' as 'web' | 'telegram', scope: 'global' as 'global' | 'ru' },
  payment: {
    needsEmailInput: false,
    validatePromo: vi.fn(),
    handleYookassaPayment: vi.fn(),
    handleStarsPayment: vi.fn(),
    successClose: vi.fn(),
  },
}));

const plan = (days: number, prefix = 'plan'): SubscriptionPlanDto => ({
  planId: `${prefix}-${days}`,
  days,
  countryCode: null,
  isTrial: false,
  planPricing: {
    total: '10.00',
    monthly: '10.00',
    fullTotal: null,
    discountPercent: 0,
    currencyCode: 'EUR',
  },
});

vi.mock('../../../../components', () => ({
  Loading: () => null,
  StarsPaymentSuccessDrawer: () => null,
  PromoDrawer: ({
    isOpen,
    onContinue,
  }: {
    isOpen: boolean;
    onContinue: (code: string) => Promise<void>;
  }) =>
    isOpen ? (
      <button type='button' onClick={() => onContinue('PROMO')}>
        promo-continue
      </button>
    ) : null,
}));
vi.mock('../../payment/hooks/usePayment', () => ({
  usePayment: () => ({
    needsEmailInput: payment.needsEmailInput,
    isPaying: false,
    isStarsPaying: false,
    starsError: null,
    successState: { isOpen: false, close: payment.successClose },
    validatePromo: payment.validatePromo,
    handleYookassaPayment: payment.handleYookassaPayment,
    handleStarsPayment: payment.handleStarsPayment,
  }),
}));
vi.mock('../../../../hooks', () => ({
  useNavigation: () => navigate,
  usePlans: () => [plan(30), plan(365)],
  useStarsPlans: () => [plan(30, 'stars'), plan(365, 'stars')],
}));
const { setNavbarVisible, terms } = vi.hoisted(() => ({
  setNavbarVisible: vi.fn(),
  terms: { isOpen: false },
}));

vi.mock('../../../../stores', () => ({
  useTermsStore: () => ({ isOpen: terms.isOpen }),
  usePlatformStore: () => ({ platformType: platform.type }),
  useNavbarStore: () => ({ setNavbarVisible }),
}));
vi.mock('../../../../runtime', () => ({
  useAppRoutes: () => ({
    profilePaymentPath: '/profile/payments',
    profileSubscriptionPath: '/profile/subscription',
  }),
}));
vi.mock('../../../../utils', async () => {
  const { mapPlans } = await import('../../../../utils/payment/planPricing');
  return { mapPlans, phCapture, currentScope: () => platform.scope };
});
vi.mock('../../../checkout/whopCheckout/utils/whopWarmUp', () => ({ warmWhopCheckout }));
vi.mock('../../payment/hooks/useSavedPayment', () => ({
  useSavedPayment: () => ({ hasActiveMethod: false, isLoading: false }),
}));
vi.mock('../PlansComponent', () => ({
  PlansComponent: ({
    onSubmit,
    onPaymentMethodChange,
    paymentMethod,
  }: {
    onSubmit: () => void;
    onPaymentMethodChange?: (method: 'yookassa' | 'stars') => void;
    paymentMethod?: string;
  }) => (
    <>
      <span>{`method:${paymentMethod ?? 'none'}`}</span>
      {onPaymentMethodChange && (
        <button type='button' onClick={() => onPaymentMethodChange('stars')}>
          stars
        </button>
      )}
      <button type='button' onClick={onSubmit}>
        continue
      </button>
    </>
  ),
}));

describe('PlansPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.type = 'web';
    platform.scope = 'global';
    terms.isOpen = false;
    payment.needsEmailInput = false;
    payment.validatePromo.mockResolvedValue(true);
    payment.handleStarsPayment.mockResolvedValue(true);
  });

  it('reports the chosen plan length in days', () => {
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(phCapture).toHaveBeenCalledWith('plan_selected', { days: 365 });
    expect(navigate).toHaveBeenCalledWith('/profile/payments/plan-365');
  });
});

describe('PlansPage warming the checkout', () => {
  it('starts loading the checkout while the payer picks a plan', () => {
    render(<PlansPage />);

    expect(warmWhopCheckout).toHaveBeenCalledWith('global');
  });
});

describe('PlansPage payment method (Telegram)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.type = 'telegram';
    platform.scope = 'global';
    payment.needsEmailInput = false;
    payment.validatePromo.mockResolvedValue(true);
    payment.handleStarsPayment.mockResolvedValue(true);
  });

  it('offers no method choice on the web, where Stars cannot be paid', () => {
    platform.type = 'web';
    render(<PlansPage />);

    expect(screen.queryByRole('button', { name: 'stars' })).toBeNull();
  });

  it('starts on YooKassa', () => {
    render(<PlansPage />);

    expect(screen.getByText('method:yookassa')).toBeTruthy();
  });

  it('reports the method the payer switches to', () => {
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));

    expect(phCapture).toHaveBeenCalledWith('payment_method_selected', {
      payment_method: 'stars',
    });
  });

  it('reports the plan and method chosen once Continue is pressed', () => {
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(phCapture).toHaveBeenCalledWith('plan_selected', {
      days: 365,
      payment_method: 'stars',
    });
  });

  it('opens the promo step straight from Continue, skipping the payment page', () => {
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(screen.getByRole('button', { name: 'promo-continue' })).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('pays with YooKassa, with the promo code, once the promo step continues', async () => {
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    await waitFor(() =>
      expect(payment.handleYookassaPayment).toHaveBeenCalledWith(undefined, 'PROMO'),
    );
    expect(payment.handleStarsPayment).not.toHaveBeenCalled();
  });

  it('does not pay with a promo code that fails validation', async () => {
    payment.validatePromo.mockResolvedValue(false);
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    await waitFor(() => expect(payment.validatePromo).toHaveBeenCalledWith('PROMO'));
    expect(payment.handleYookassaPayment).not.toHaveBeenCalled();
  });

  it('pays with Stars when Stars is picked, then leaves for the subscription page', async () => {
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/profile/subscription'));
    expect(payment.handleStarsPayment).toHaveBeenCalledWith('PROMO');
    expect(payment.handleYookassaPayment).not.toHaveBeenCalled();
  });

  it('stays on the page when the Stars invoice is not paid', async () => {
    payment.handleStarsPayment.mockResolvedValue(false);
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    await waitFor(() => expect(payment.handleStarsPayment).toHaveBeenCalled());
    expect(navigate).not.toHaveBeenCalled();
  });

  it('still goes to the payment page when an email must be given first', () => {
    payment.needsEmailInput = true;
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(navigate).toHaveBeenCalledWith('/profile/payments/plan-365');
  });
});

describe('PlansPage navigation bar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    terms.isOpen = false;
  });

  it('keeps the navigation bar while nothing is open over the page', () => {
    render(<PlansPage />);

    expect(setNavbarVisible).toHaveBeenLastCalledWith(true);
  });

  it('hides the navigation bar while the terms popup is open', () => {
    terms.isOpen = true;
    render(<PlansPage />);

    expect(setNavbarVisible).toHaveBeenLastCalledWith(false);
  });
});
