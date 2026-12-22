/**
 * useTelegramStarsPayment — paying for a plan with Telegram Stars inside the
 * mini app. The backend creates the invoice; Telegram's own sheet takes the
 * payment.
 */
import { act, renderHook } from '@testing-library/react';
import type { SubscriptionPlanDto } from '@workspace/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTelegramStarsPayment } from '../useTelegramStarsPayment';

const { createInvoice, openInvoice, trackCheckoutStarted, recordSubscriptionPayment } = vi.hoisted(
  () => ({
    recordSubscriptionPayment: vi.fn(),
    createInvoice: vi.fn(),
    openInvoice: vi.fn(),
    trackCheckoutStarted: vi.fn(),
  }),
);

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@heroui/react', () => ({ useOverlayState: () => ({ open: vi.fn() }) }));
vi.mock('@tma.js/sdk-react', () => ({ invoice: { openUrl: openInvoice } }));
vi.mock('../../../../../api', () => ({
  useRemnawaveApi: () => ({
    getSubscriptionInfoByShortUuid: async () => ({ user: { expiresAt: 'later' } }),
  }),
}));
vi.mock('../../../../../env', () => ({ coreEnv: { extraDevicePriceStars: 50 } }));
vi.mock('../../../../../hooks', () => ({
  useCreateTelegramStarsInvoice: () => ({ isLoading: false, execute: createInvoice }),
}));
vi.mock('../../../../../runtime', () => ({ usePaymentsApi: () => ({}) }));
vi.mock('../../../../../stores', () => ({
  usePlansPageStore: { getState: () => ({ actions: { recordSubscriptionPayment } }) },
  useAuthStoreInfo: () => ({
    rmnUser: { id: 42, telegramId: 777, shortUuid: 'short-1', status: 'ACTIVE' },
  }),
  usePlatformStore: () => ({ platformType: 'tma' }),
  useSubscriptionInfoStore: Object.assign(() => ({ setSubscriptionInfo: vi.fn() }), {
    getState: () => ({ subscription: { user: { expiresAt: 'before' } } }),
  }),
}));
vi.mock('../../../../../utils', () => ({ trackCheckoutStarted }));

const plan90 = { planId: 'stars-90', days: 90 } as SubscriptionPlanDto;

describe('useTelegramStarsPayment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createInvoice.mockResolvedValue({ invoiceLink: 'https://t.me/$invoice' });
    openInvoice.mockResolvedValue('cancelled');
  });

  it('reports the checkout starting once the invoice is created, with the plan being bought', async () => {
    const { result } = renderHook(() => useTelegramStarsPayment(plan90));

    await act(() => result.current.handleStarsPayment());

    expect(trackCheckoutStarted).toHaveBeenCalledWith({ paymentProvider: 'stars', days: 90 });
    expect(openInvoice).toHaveBeenCalledWith('https://t.me/$invoice');
  });

  it('asks for an invoice for the chosen plan, which sets its price and period', async () => {
    const { result } = renderHook(() => useTelegramStarsPayment(plan90));

    await act(() => result.current.handleStarsPayment('PROMO'));

    expect(createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 42, planId: 'stars-90', promoCode: 'PROMO' }),
    );
  });

  it('records the payment once paid, so the promo and first-purchase offer are dropped', async () => {
    openInvoice.mockResolvedValue('paid');
    const { result } = renderHook(() => useTelegramStarsPayment(plan90));

    vi.useFakeTimers();
    await act(async () => {
      const payment = result.current.handleStarsPayment('PROMO');
      await vi.advanceTimersByTimeAsync(1000);
      await payment;
    });
    vi.useRealTimers();

    expect(recordSubscriptionPayment).toHaveBeenCalledTimes(1);
  });

  it('records nothing when the invoice is dismissed', async () => {
    const { result } = renderHook(() => useTelegramStarsPayment(plan90));

    await act(() => result.current.handleStarsPayment('PROMO'));

    expect(recordSubscriptionPayment).not.toHaveBeenCalled();
  });

  it('tells the caller the invoice was paid, so it can leave the page', async () => {
    openInvoice.mockResolvedValue('paid');
    const { result } = renderHook(() => useTelegramStarsPayment(plan90));

    vi.useFakeTimers();
    let paid: boolean | undefined;
    await act(async () => {
      const payment = result.current.handleStarsPayment();
      await vi.advanceTimersByTimeAsync(1000);
      paid = await payment;
    });
    vi.useRealTimers();

    expect(paid).toBe(true);
  });

  it('tells the caller nothing was paid when the invoice is dismissed', async () => {
    const { result } = renderHook(() => useTelegramStarsPayment(plan90));

    let paid: boolean | undefined;
    await act(async () => {
      paid = await result.current.handleStarsPayment();
    });

    expect(paid).toBe(false);
  });

  it('asks for no invoice before a plan is chosen', async () => {
    const { result } = renderHook(() => useTelegramStarsPayment(undefined));

    await act(() => result.current.handleStarsPayment());

    expect(createInvoice).not.toHaveBeenCalled();
  });

  it('reports no checkout starting when no invoice could be created', async () => {
    createInvoice.mockResolvedValue(null);
    const { result } = renderHook(() => useTelegramStarsPayment(plan90));

    await act(() => result.current.handleStarsPayment());

    expect(trackCheckoutStarted).not.toHaveBeenCalled();
  });
});
