/**
 * PlansPage (profile) — picking a plan before paying. Plan lengths are in days.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminPaymentDto, SubscriptionPlanDto } from '@workspace/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlansPageStore } from '../../../../stores';
import PlansPage from '../PlansPage';

const { hapticSuccess } = vi.hoisted(() => ({ hapticSuccess: vi.fn() }));
const { phCapture, navigate, warmWhopCheckout, platform, payment, history } = vi.hoisted(() => ({
  history: { getMyTransactions: vi.fn() },
  phCapture: vi.fn(),
  navigate: vi.fn(),
  warmWhopCheckout: vi.fn(),
  platform: { type: 'web' as 'web' | 'telegram', scope: 'global' as 'global' | 'ru' },
  payment: {
    needsEmailInput: false,
    checkPromo: vi.fn(),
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

vi.mock('../../../../utils/browser/haptics', () => ({ hapticSuccess, hapticImpact: vi.fn() }));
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
    checkPromo: payment.checkPromo,
    handleYookassaPayment: payment.handleYookassaPayment,
    handleStarsPayment: payment.handleStarsPayment,
  }),
}));
vi.mock('../../../../hooks', () => ({
  useNavigation: () => navigate,
  useBackButton,
  usePlans: () => [plan(30), plan(365)],
  useStarsPlans: () => [plan(30, 'stars'), plan(365, 'stars')],
}));
const { setNavbarVisible, terms, useBackButton, account } = vi.hoisted(() => ({
  setNavbarVisible: vi.fn(),
  useBackButton: vi.fn(),
  account: { status: 'ACTIVE' as 'ACTIVE' | 'EXPIRED' },
  terms: { isOpen: false },
}));

vi.mock('../../../../stores', async () => ({
  ...(await import('../../../../stores/plans-page')),
  useTermsStore: () => ({ isOpen: terms.isOpen }),
  usePlatformStore: () => ({ platformType: platform.type }),
  useNavbarStore: () => ({ setNavbarVisible }),
  useAuthStoreInfo: () => ({ rmnUser: { status: account.status } }),
}));
vi.mock('../../../../runtime', () => ({
  usePaymentsApi: () => history,
  useAppRoutes: () => ({
    profileHomePath: '/profile/home',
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
    onPromoPress,
    onPromoRemove,
    appliedPromo,
    promoEffect,
  }: {
    onSubmit: () => void;
    onPromoPress?: () => void;
    onPromoRemove?: () => void;
    appliedPromo?: string;
    promoEffect?: { type: string };
    onPaymentMethodChange?: (method: 'yookassa' | 'stars') => void;
    paymentMethod?: string;
    activePeriod: number;
    showPriceOnButton?: boolean;
    handleSelectionChange: (key: string) => void;
  }) => (
    <>
      <span>{`method:${paymentMethod ?? 'none'}`}</span>
      <span>{`selected:${activePeriod}`}</span>
      <span>{`applied-promo:${appliedPromo ?? 'none'}`}</span>
      <span>{`promo-effect:${promoEffect?.type ?? 'none'}`}</span>
      <span>{`priced-button:${showPriceOnButton ? 'yes' : 'no'}`}</span>
      <button type='button' onClick={() => handleSelectionChange('30')}>
        pick-30
      </button>
      {onPaymentMethodChange && (
        <button type='button' onClick={() => onPaymentMethodChange('stars')}>
          stars
        </button>
      )}
      {onPromoPress && (
        <button type='button' onClick={onPromoPress}>
          have-promo
        </button>
      )}
      <button type='button' onClick={onPromoRemove}>
        remove-promo
      </button>
      <button type='button' onClick={onSubmit}>
        continue
      </button>
    </>
  ),
}));

beforeEach(() => {
  usePlansPageStore.getState().actions.resetState();
});

describe('PlansPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.type = 'web';
    platform.scope = 'global';
    terms.isOpen = false;
    payment.needsEmailInput = false;
    payment.checkPromo.mockResolvedValue({ valid: true });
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
    payment.checkPromo.mockResolvedValue({ valid: true });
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

  it('pays with YooKassa straight from Continue, skipping the payment page', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    await waitFor(() =>
      expect(payment.handleYookassaPayment).toHaveBeenCalledWith(undefined, undefined),
    );
    expect(screen.queryByRole('button', { name: 'promo-continue' })).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the promo step from the promo button without paying', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'have-promo' }));

    expect(screen.getByRole('button', { name: 'promo-continue' })).toBeTruthy();
    expect(payment.handleYookassaPayment).not.toHaveBeenCalled();
  });

  it('pays with the applied promo code once Continue is pressed', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'have-promo' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'promo-continue' })).toBeNull(),
    );
    expect(payment.handleYookassaPayment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    await waitFor(() =>
      expect(payment.handleYookassaPayment).toHaveBeenCalledWith(undefined, 'PROMO'),
    );
    expect(payment.handleStarsPayment).not.toHaveBeenCalled();
  });

  it('names the applied promo code once the promo step applies it', async () => {
    await renderPage();
    expect(screen.getByText('applied-promo:none')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'have-promo' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    expect(await screen.findByText('applied-promo:PROMO')).toBeTruthy();
  });

  it('gives a success haptic once the promo is applied', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'have-promo' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));
    await screen.findByText('applied-promo:PROMO');

    expect(hapticSuccess).toHaveBeenCalledOnce();
  });

  it('hands the applied promo effect to the plans, so the price can show the discount', async () => {
    payment.checkPromo.mockResolvedValue({
      valid: true,
      effect: { type: 'percentage', percent: 15 },
    });
    await renderPage();
    expect(screen.getByText('promo-effect:none')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'have-promo' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));

    expect(await screen.findByText('promo-effect:percentage')).toBeTruthy();
  });

  it('keeps the applied promo and its discount after leaving the page and coming back', async () => {
    payment.checkPromo.mockResolvedValue({
      valid: true,
      effect: { type: 'percentage', percent: 15 },
    });
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'have-promo' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));
    await screen.findByText('applied-promo:PROMO');

    cleanup();
    render(<PlansPage />);

    expect(screen.getByText('applied-promo:PROMO')).toBeTruthy();
    expect(screen.getByText('promo-effect:percentage')).toBeTruthy();
    expect(history.getMyTransactions).toHaveBeenCalledTimes(1);
  });

  it('pays without the promo once it is discarded', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'have-promo' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));
    await screen.findByText('applied-promo:PROMO');

    fireEvent.click(screen.getByRole('button', { name: 'remove-promo' }));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    expect(screen.getByText('applied-promo:none')).toBeTruthy();
    await waitFor(() =>
      expect(payment.handleYookassaPayment).toHaveBeenCalledWith(undefined, undefined),
    );
  });

  it('does not apply a promo code that fails validation', async () => {
    payment.checkPromo.mockResolvedValue({ valid: false });
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'have-promo' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));
    await waitFor(() => expect(payment.checkPromo).toHaveBeenCalledWith('PROMO'));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    await waitFor(() =>
      expect(payment.handleYookassaPayment).toHaveBeenCalledWith(undefined, undefined),
    );
    expect(hapticSuccess).not.toHaveBeenCalled();
  });

  it('pays with Stars and the applied promo when Stars is picked, then leaves for the subscription page', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'have-promo' }));
    fireEvent.click(screen.getByRole('button', { name: 'promo-continue' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'promo-continue' })).toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/profile/subscription'));
    expect(payment.handleStarsPayment).toHaveBeenCalledWith('PROMO');
    expect(payment.handleYookassaPayment).not.toHaveBeenCalled();
  });

  it('stays on the page when the Stars invoice is not paid', async () => {
    payment.handleStarsPayment.mockResolvedValue(false);
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'continue' }));

    await waitFor(() => expect(payment.handleStarsPayment).toHaveBeenCalled());
    expect(navigate).not.toHaveBeenCalled();
  });

  it('offers no promo button when the payment page takes over', async () => {
    payment.needsEmailInput = true;
    await renderPage();

    expect(screen.queryByRole('button', { name: 'have-promo' })).toBeNull();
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

describe('PlansPage, the way back to the welcome screen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    history.getMyTransactions.mockResolvedValue([]);
    account.status = 'EXPIRED';
  });
  afterEach(cleanup);

  it('leads an expired account that never paid back to it', async () => {
    await renderPage();

    const [goBack] = useBackButton.mock.lastCall ?? [];
    goBack();

    expect(navigate).toHaveBeenCalledWith('/profile/home');
  });

  it('is not offered to a trial still running, which has tabs', async () => {
    account.status = 'ACTIVE';

    await renderPage();
    await waitFor(() => expect(history.getMyTransactions).toHaveBeenCalled());

    expect(useBackButton).not.toHaveBeenCalled();
  });

  it('is not offered to an expired account that has paid before', async () => {
    paidBefore();

    await renderPage();

    expect(useBackButton).not.toHaveBeenCalled();
  });
});
