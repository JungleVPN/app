/**
 * PlansPage (profile) — picking a plan before paying. Plan lengths are in days.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { SubscriptionPlanDto } from '@workspace/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PlansPage from '../PlansPage';

const { phCapture, navigate, warmWhopCheckout, platform } = vi.hoisted(() => ({
  phCapture: vi.fn(),
  navigate: vi.fn(),
  warmWhopCheckout: vi.fn(),
  platform: { type: 'web' as 'web' | 'telegram' },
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

vi.mock('../../../../components', () => ({ Loading: () => null }));
vi.mock('../../../../hooks', () => ({
  useNavigation: () => navigate,
  usePlans: () => [plan(30), plan(365)],
  useStarsPlans: () => [plan(30, 'stars'), plan(365, 'stars')],
}));
vi.mock('../../../../stores', () => ({
  usePlatformStore: () => ({ platformType: platform.type }),
}));
vi.mock('../../../../runtime', () => ({
  useAppRoutes: () => ({ profilePaymentPath: '/profile/payments' }),
}));
vi.mock('../../../../utils', async () => {
  const { mapPlans } = await import('../../../../utils/payment/planPricing');
  return { mapPlans, phCapture, currentScope: () => 'global' };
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

  it('takes the payer to checkout with the Stars plan once Stars is picked', () => {
    render(<PlansPage />);

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(phCapture).toHaveBeenCalledWith('plan_selected', {
      days: 365,
      payment_method: 'stars',
    });
    expect(navigate).toHaveBeenCalledWith('/profile/payments/stars-365');
  });
});
