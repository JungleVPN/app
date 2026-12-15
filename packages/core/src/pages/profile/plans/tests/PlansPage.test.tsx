/**
 * PlansPage (profile) — picking a plan before paying. Plan lengths are in days.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminPaymentDto, SubscriptionPlanDto } from '@workspace/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PlansPage from '../PlansPage';

const { phCapture, navigate, warmWhopCheckout, platform, payment, history } = vi.hoisted(() => ({
  history: { getMyTransactions: vi.fn() },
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
    total: prefix === 'stars' ? String(days * 5) : `${days}.50`,
    monthly: '10.00',
    fullTotal: null,
    discountPercent: 0,
    currencyCode: prefix === 'stars' ? 'XTR' : 'EUR',
  },
});

const transaction = (overrides: Partial<AdminPaymentDto> = {}): AdminPaymentDto => ({
  paymentId: 'pay-1',
  provider: 'yookassa',
  userId: 1,
  telegramId: null,
  status: 'succeeded',
  purpose: 'subscription',
  amount: '200',
  currency: 'RUB',
  selectedPeriod: 30,
  createdAt: new Date('2026-11-01'),
  paidAt: new Date('2026-11-01'),
  ...overrides,
});

const paidBefore = () => history.getMyTransactions.mockResolvedValue([transaction()]);

const renderPage = async () => {
  render(<PlansPage />);
  await screen.findByRole('button', { name: 'continue' });
};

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
  usePaymentsApi: () => history,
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
    activePeriod,
    showPriceOnButton,
    handleSelectionChange,
  }: {
    onSubmit: () => void;
    onPaymentMethodChange?: (method: 'yookassa' | 'stars') => void;
    paymentMethod?: string;
    activePeriod: number;
    showPriceOnButton?: boolean;
    handleSelectionChange: (key: string) => void;
  }) => (
    <>
      <span>{`method:${paymentMethod ?? 'none'}`}</span>
      <span>{`selected:${activePeriod}`}</span>
      <span>{`priced-button:${showPriceOnButton ? 'yes' : 'no'}`}</span>
      <button type='button' onClick={() => handleSelectionChange('30')}>
        pick-30
      </button>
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
    paidBefore();
  });

  it('reports the chosen plan length, price and currency', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(phCapture).toHaveBeenCalledWith('plan_selected', {
      days: 365,
      amount: 365.5,
      currency: 'EUR',
    });
    expect(navigate).toHaveBeenCalledWith('/profile/payments/plan-365');
  });
});

describe('PlansPage warming the checkout', () => {
  it('starts loading the checkout while the payer picks a plan', async () => {
    paidBefore();
    await renderPage();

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
    paidBefore();
  });

  it('offers no method choice on the web, where Stars cannot be paid', async () => {
    platform.type = 'web';
    await renderPage();

    expect(screen.queryByRole('button', { name: 'stars' })).toBeNull();
  });

  it('starts on YooKassa', async () => {
    await renderPage();

    expect(screen.getByText('method:yookassa')).toBeTruthy();
  });

  it('reports the method the payer switches to', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));

    expect(phCapture).toHaveBeenCalledWith('payment_method_selected', {
      payment_method: 'stars',
    });
  });

  it('reports the plan and method chosen once Continue is pressed', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(phCapture).toHaveBeenCalledWith('plan_selected', {
      days: 365,
      amount: 1825,
      currency: 'XTR',
      payment_method: 'stars',
    });
  });

  it('opens the promo step straight from Continue, skipping the payment page', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(screen.getByRole('button', { name: 'promo-continue' })).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('pays with YooKassa, with the promo code, once the promo step continues', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    await waitFor(() =>
      expect(payment.handleYookassaPayment).toHaveBeenCalledWith(undefined, 'PROMO'),
    );
    expect(payment.handleStarsPayment).not.toHaveBeenCalled();
  });

  it('does not pay with a promo code that fails validation', async () => {
    payment.validatePromo.mockResolvedValue(false);
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    await waitFor(() => expect(payment.validatePromo).toHaveBeenCalledWith('PROMO'));
    expect(payment.handleYookassaPayment).not.toHaveBeenCalled();
  });

  it('pays with Stars when Stars is picked, then leaves for the subscription page', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/profile/subscription'));
    expect(payment.handleStarsPayment).toHaveBeenCalledWith('PROMO');
    expect(payment.handleYookassaPayment).not.toHaveBeenCalled();
  });

  it('stays on the page when the Stars invoice is not paid', async () => {
    payment.handleStarsPayment.mockResolvedValue(false);
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    await waitFor(() => expect(payment.handleStarsPayment).toHaveBeenCalled());
    expect(navigate).not.toHaveBeenCalled();
  });

  it('still goes to the payment page when an email must be given first', async () => {
    payment.needsEmailInput = true;
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(navigate).toHaveBeenCalledWith('/profile/payments/plan-365');
  });
});

describe('PlansPage navigation bar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    terms.isOpen = false;
    paidBefore();
  });

  it('keeps the navigation bar while nothing is open over the page', async () => {
    await renderPage();

    expect(setNavbarVisible).toHaveBeenLastCalledWith(true);
  });

  it('hides the navigation bar while the terms popup is open', async () => {
    terms.isOpen = true;
    await renderPage();

    expect(setNavbarVisible).toHaveBeenLastCalledWith(false);
  });
});

describe('PlansPage for a first purchase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.type = 'telegram';
    platform.scope = 'ru';
    payment.needsEmailInput = false;
  });

  it('lands someone who has never paid on the 30-day plan', async () => {
    history.getMyTransactions.mockResolvedValue([]);
    await renderPage();

    expect(screen.getByText('selected:30')).toBeTruthy();
    expect(screen.getByText('priced-button:yes')).toBeTruthy();
  });

  it('lands a returning payer on the 365-day plan, with the plain button', async () => {
    paidBefore();
    await renderPage();

    expect(screen.getByText('selected:365')).toBeTruthy();
    expect(screen.getByText('priced-button:no')).toBeTruthy();
  });

  it('still counts as a first purchase when only an extra device was paid for', async () => {
    history.getMyTransactions.mockResolvedValue([transaction({ purpose: 'extra_device' })]);
    await renderPage();

    expect(screen.getByText('selected:30')).toBeTruthy();
  });

  it('still counts as a first purchase when a subscription payment never settled', async () => {
    history.getMyTransactions.mockResolvedValue([
      transaction({ status: 'canceled', paidAt: null }),
    ]);
    await renderPage();

    expect(screen.getByText('selected:30')).toBeTruthy();
  });

  it('keeps the returning default when the payment history cannot be read', async () => {
    history.getMyTransactions.mockRejectedValue(new Error('offline'));
    await renderPage();

    expect(screen.getByText('selected:365')).toBeTruthy();
    expect(screen.getByText('priced-button:no')).toBeTruthy();
    expect(phCapture).toHaveBeenCalledWith('plans_viewed', {
      default_days: 365,
      is_first_purchase: null,
      variant: 'default',
    });
  });

  it('shows nothing to pick from until the payment history has answered', () => {
    history.getMyTransactions.mockReturnValue(new Promise(() => {}));
    render(<PlansPage />);

    expect(screen.queryByRole('button', { name: 'continue' })).toBeNull();
    expect(phCapture).not.toHaveBeenCalledWith('plans_viewed', expect.anything());
  });

  it('reports the default plan and whether this is a first purchase, once', async () => {
    history.getMyTransactions.mockResolvedValue([]);
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));

    expect(phCapture.mock.calls.filter(([event]) => event === 'plans_viewed')).toEqual([
      ['plans_viewed', { default_days: 30, is_first_purchase: true, variant: 'default' }],
    ]);
  });

  it('reports a returning payer viewing the plans', async () => {
    paidBefore();
    await renderPage();

    expect(phCapture).toHaveBeenCalledWith('plans_viewed', {
      default_days: 365,
      is_first_purchase: false,
      variant: 'default',
    });
  });

  it('reports the plan the payer switched to, with its price', async () => {
    history.getMyTransactions.mockResolvedValue([]);
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(phCapture).toHaveBeenCalledWith('plan_selected', {
      days: 30,
      amount: 30.5,
      currency: 'EUR',
      payment_method: 'yookassa',
    });
  });

  it("keeps the payer's own pick over the default", async () => {
    paidBefore();
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'pick-30' }));

    expect(screen.getByText('selected:30')).toBeTruthy();
  });
});
