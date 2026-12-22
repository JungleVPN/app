/**
 * RuStartCheckoutPage — what happens between a validated payer and YooKassa.
 *
 * The shared parts (email validation, the active-subscription dialog, plan
 * resolution) belong to `useCheckout` and are exercised through it; what is
 * specific to this page is the redirect out of the app, and the payment id it
 * has to leave behind first — `/payment/success` sees the same return URL
 * whether the payer paid or cancelled, and that id is all that tells them apart.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PROMO_CODE_INVALID_CODE } from '@workspace/types';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../../api';
import type { CheckoutRequest } from '../../getSubscription/hooks/useCheckout';
import RuStartCheckoutPage from '../RuStartCheckoutPage';

const {
  createPublicYookassaSession,
  checkPublicYookassaPromoCode,
  rememberPendingYookassaPayment,
  rememberPendingPurchase,
  trackCheckoutStarted,
  useCheckout,
  loadPlans,
} = vi.hoisted(() => ({
  loadPlans: vi.fn(),
  createPublicYookassaSession: vi.fn(),
  checkPublicYookassaPromoCode: vi.fn(),
  rememberPendingYookassaPayment: vi.fn(),
  rememberPendingPurchase: vi.fn(),
  trackCheckoutStarted: vi.fn(),
  useCheckout: vi.fn(),
}));

vi.mock('../../../../runtime', () => ({
  usePaymentsApi: () => ({ createPublicYookassaSession, checkPublicYookassaPromoCode }),
  useAppRoutes: () => ({ paymentReturnPath: '/payment/success' }),
}));
vi.mock('../../../../utils', () => ({
  getAdClicks: () => ({ gclid: 'g-1' }),
  rememberPendingYookassaPayment,
  rememberPendingPurchase,
  trackCheckoutStarted,
}));
vi.mock('../../../../components', () => ({
  Loading: () => null,
  PaymentMethodIcons: () => null,
  LoadError: ({ reason, onRetry }: { reason: string; onRetry: () => void }) => (
    <button type='button' data-reason={reason} onClick={onRetry}>
      retry
    </button>
  ),
}));
vi.mock('../../../../hooks', () => ({ loadPlans }));
vi.mock('../../../../ui', () => ({
  Paragraph: ({ children }: { children?: ReactNode }) => <p>{children}</p>,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${Object.values(values).join(' ')}` : key,
  }),
}));
vi.mock('../../getSubscription/components/CheckoutForm', () => ({
  CheckoutForm: ({
    promoCodeSlot,
    promoDiscount,
  }: {
    promoCodeSlot?: ReactNode;
    promoDiscount?: { total?: string; label: string };
  }) => (
    <>
      {promoCodeSlot}
      {promoDiscount && (
        <p data-testid='promo-discount'>
          {promoDiscount.total ?? 'unchanged'} · {promoDiscount.label}
        </p>
      )}
    </>
  ),
}));
vi.mock('../../getSubscription/components/ActiveSubscriptionDialog', () => ({
  ActiveSubscriptionDialog: () => null,
}));
vi.mock('../../getSubscription/hooks/useCheckout', () => ({ useCheckout }));

const plan = (total: string, currencyCode: string) => ({
  planId: 'ru-3',
  planPricing: { total, currencyCode },
});

/** Renders the page and hands back the `startCheckout` it gave `useCheckout`. */
function renderPage(
  shownPlan: ReturnType<typeof plan> | null = plan('1490', 'RUB'),
): (request: CheckoutRequest) => Promise<void> {
  let startCheckout: ((request: CheckoutRequest) => Promise<void>) | undefined;
  useCheckout.mockImplementation((start: (request: CheckoutRequest) => Promise<void>) => {
    startCheckout = start;
    return {
      isLoading: false,
      plan: shownPlan ?? undefined,
      payerEmail: 'payer@test.com',
      activeSubscriptionEmail: null,
    };
  });

  render(<RuStartCheckoutPage />);

  if (!startCheckout) throw new Error('the page never handed useCheckout a startCheckout');
  return startCheckout;
}

describe('RuStartCheckoutPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { origin: 'https://ru.jungle.test', href: '' },
    });
    window.tolt_referral = 'tolt-1';
    createPublicYookassaSession.mockResolvedValue({ id: 'pay-1', url: 'https://yookassa/pay-1' });
  });

  afterEach(cleanup);

  it('asks the backend for a payment against this domain’s return URL, with the last ad click', async () => {
    await renderPage()({ email: 'payer@test.com', planId: 'ru-3', selectedPeriod: 3 });

    expect(createPublicYookassaSession).toHaveBeenCalledWith({
      email: 'payer@test.com',
      planId: 'ru-3',
      returnUrl: 'https://ru.jungle.test/payment/success',
      toltReferralId: 'tolt-1',
      adClicks: { gclid: 'g-1' },
    });
  });

  it('remembers the payment before handing the payer to YooKassa', async () => {
    await renderPage()({ email: 'payer@test.com', planId: 'ru-1', selectedPeriod: 1 });

    expect(rememberPendingYookassaPayment).toHaveBeenCalledWith('pay-1');
    expect(window.location.href).toBe('https://yookassa/pay-1');
  });

  it('leaves the purchase behind for Google Ads, with the payment id and the plan total', async () => {
    await renderPage(plan('1490', 'RUB'))({
      email: 'payer@test.com',
      planId: 'ru-3',
      selectedPeriod: 3,
    });

    expect(rememberPendingPurchase).toHaveBeenCalledWith({
      transactionId: 'pay-1',
      value: 1490,
      currency: 'RUB',
    });
  });

  it('leaves the purchase behind without an amount when the plan is not known', async () => {
    await renderPage(null)({ email: 'payer@test.com', planId: 'ru-3', selectedPeriod: 3 });

    expect(rememberPendingPurchase).toHaveBeenCalledWith({ transactionId: 'pay-1' });
  });

  it('reports the checkout starting, with the plan being bought', async () => {
    await renderPage()({ email: 'payer@test.com', planId: 'ru-6', selectedPeriod: 6 });

    expect(trackCheckoutStarted).toHaveBeenCalledWith({ paymentProvider: 'yookassa', days: 6 });
  });

  // A session with no confirmation URL is nothing to send anyone to: staying
  // put leaves the form usable, where a redirect to `undefined` would not.
  it('stays on the page when the backend returns no confirmation URL', async () => {
    createPublicYookassaSession.mockResolvedValue({ id: 'pay-2', url: '' });

    await renderPage()({ email: 'payer@test.com', planId: 'ru-1', selectedPeriod: 1 });

    expect(rememberPendingYookassaPayment).not.toHaveBeenCalled();
    expect(rememberPendingPurchase).not.toHaveBeenCalled();
    expect(window.location.href).toBe('');
  });

  // useCheckout turns a rejection into the right message or the
  // active-subscription dialog, so the failure has to reach it.
  it('lets a refused checkout propagate to useCheckout', async () => {
    const refusal = new Error('refused');
    createPublicYookassaSession.mockRejectedValue(refusal);

    await expect(
      renderPage()({ email: 'payer@test.com', planId: 'ru-1', selectedPeriod: 1 }),
    ).rejects.toBe(refusal);
  });

  it('offers a retry instead of the form when the plans could not be loaded', () => {
    useCheckout.mockReturnValue({
      isLoading: false,
      loadFailed: true,
      activeSubscriptionEmail: null,
    });
    render(<RuStartCheckoutPage />);
    expect(screen.getByRole('button', { name: 'retry' }).getAttribute('data-reason')).toBe(
      'failed_to_load_plans',
    );

    fireEvent.click(screen.getByRole('button', { name: 'retry' }));

    expect(loadPlans).toHaveBeenCalledTimes(1);
  });

  describe('promo code', () => {
    const applyPromo = async (code: string) => {
      fireEvent.change(screen.getByLabelText('whopCheckout.promo_code'), {
        target: { value: code },
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'whopCheckout.promo_apply' }));
      });
    };

    const pay = (start: (request: CheckoutRequest) => Promise<void>) =>
      start({ email: 'payer@test.com', planId: 'ru-3', selectedPeriod: 3 });

    /** The `startCheckout` of the latest render, which knows the applied code. */
    const latestStart = (): ((request: CheckoutRequest) => Promise<void>) =>
      useCheckout.mock.lastCall?.[0];

    it('checks the code for the payer and the plan', async () => {
      checkPublicYookassaPromoCode.mockResolvedValue({
        code: 'BONUS',
        effect: { type: 'bonus_months', days: 30 },
      });
      renderPage();

      await applyPromo('bonus');

      expect(checkPublicYookassaPromoCode).toHaveBeenCalledWith({
        email: 'payer@test.com',
        planId: 'ru-3',
        promoCode: 'bonus',
      });
      expect(screen.getByTestId('promo-discount').textContent).toBe(
        'unchanged · getSubscription.promo.bonus_days 30',
      );
    });

    it('takes a percentage off the order, the payment and the reported purchase', async () => {
      checkPublicYookassaPromoCode.mockResolvedValue({
        code: 'SAVE10',
        effect: { type: 'percentage', percent: 10 },
      });
      renderPage(plan('1490', 'RUB'));

      await applyPromo('save10');
      await pay(latestStart());

      expect(screen.getByTestId('promo-discount').textContent).toBe(
        '1341 · getSubscription.promo_discount 10',
      );
      expect(createPublicYookassaSession).toHaveBeenCalledWith(
        expect.objectContaining({ promoCode: 'SAVE10' }),
      );
      expect(rememberPendingPurchase).toHaveBeenCalledWith(
        expect.objectContaining({ value: 1341 }),
      );
    });

    it('drops a code the payment refuses, and lets the refusal reach useCheckout', async () => {
      checkPublicYookassaPromoCode.mockResolvedValue({
        code: 'NEW',
        effect: { type: 'bonus_months', days: 30 },
      });
      const refusal = new ApiClientError({
        status: 400,
        message: 'no',
        data: { code: PROMO_CODE_INVALID_CODE },
      });
      createPublicYookassaSession.mockRejectedValue(refusal);
      renderPage();
      await applyPromo('new');

      await act(async () => {
        await expect(pay(latestStart())).rejects.toBe(refusal);
      });

      expect(screen.queryByTestId('promo-discount')).toBeNull();
      expect(screen.getByLabelText<HTMLInputElement>('whopCheckout.promo_code').value).toBe('');
    });

    it('keeps the applied code when the payment fails for another reason', async () => {
      checkPublicYookassaPromoCode.mockResolvedValue({
        code: 'NEW',
        effect: { type: 'bonus_months', days: 30 },
      });
      createPublicYookassaSession.mockRejectedValue(new Error('down'));
      renderPage();
      await applyPromo('new');

      await act(async () => {
        await expect(pay(latestStart())).rejects.toThrow('down');
      });

      expect(screen.getByTestId('promo-discount')).toBeTruthy();
    });
  });
});
