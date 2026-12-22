import 'reflect-metadata';
import * as process from 'node:process';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { AdConversionsService } from '@payments/ad-conversions/ad-conversions.service';
import type { AnalyticsClientService } from '@payments/analytics/analytics-client.service';
import type { RemnaUserResolverService } from '@payments/auth/remna-user-resolver.service';
import { PlanService } from '@payments/catalog/plan.service';
import type { PaymentStatusService } from '@payments/payment-status/payment-status.service';
import { PromoInvalidError, type PromoService } from '@payments/promo/promo.service';
import type { YooKassaProvider } from '@payments/providers/yookassa/yookassa.provider';
import { YookassaService } from '@payments/providers/yookassa/yookassa.service';
import type { ToltService } from '@payments/tolt/tolt.service';
import type { PaymentsUtils } from '@payments/utils/utils';
import type { Plan, SavedPaymentMethod, YookassaPayment } from '@workspace/database';
import {
  PaymentWebhookNotification,
  PROMO_CODE_INVALID_CODE,
  WebhookEventEnum,
} from '@workspace/types';
import type { Repository } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@workspace/database', () => {
  return {
    YookassaPayment: class {},
    PaddlePayment: class {},
    WhopPayment: class {},
    TelegramStarsPayment: class {},
    StripePayment: class {},
    SavedPaymentMethod: class {},
    Promo: class {},
    PromoRedemption: class {},
    ToltReferral: class {},
    ToltTransaction: class {},
    FxRate: class {},
    Plan: class {},
  };
});

// Cast via `unknown` because the fixture uses plain string literals
// instead of PaymentMethodsEnum / BankCardTypeEnum — matches real webhook JSON.
const makeSucceededPayload = (overrides: Partial<any> = {}): PaymentWebhookNotification =>
  ({
    type: 'notification' as const,
    event: 'payment.succeeded' as const,
    object: {
      id: 'pay_1',
      status: 'succeeded' as const,
      paid: true,
      amount: { value: '100', currency: 'RUB' },
      payment_method: {
        type: 'bank_card',
        id: 'pm_1',
        saved: true,
        title: 'Visa 1234',
        card: {
          last4: '1234',
          first6: '400000',
          expiry_month: '12',
          expiry_year: '2030',
          card_type: 'Visa',
          issuer_country: 'RU',
        },
      },
      created_at: '2026-01-01T00:00:00Z',
      refundable: true,
      test: false,
      metadata: {
        email: 'example@mail.com',
      },
      ...overrides,
    },
  }) as unknown as PaymentWebhookNotification;

const makeRefundPayload = (overrides: Partial<any> = {}): any => ({
  type: 'notification',
  event: 'refund.succeeded',
  object: {
    id: 'ref_1',
    payment_id: 'pay_1',
    status: 'succeeded',
    amount: { value: '200.00', currency: 'RUB' },
    created_at: '2026-01-02T00:00:00Z',
    ...overrides,
  },
});

describe('YookassaService', () => {
  let service: YookassaService;

  let yookassaPaymentRepo: Repository<YookassaPayment>;
  let savedMethodRepo: Repository<SavedPaymentMethod>;
  let yooKassaProvider: YooKassaProvider;
  let paymentStatusService: PaymentStatusService;
  let eventEmitter: EventEmitter2;

  let mockYkUpdate: any;
  let mockYkFindOneBy: any;
  let mockYkCount: any;
  let mockYkFind: any;
  let mockYkCreate: any;
  let mockYkSave: any;

  let mockSmFind: any;
  let mockSmDelete: any;

  let mockProviderCreate: any;
  let mockPromoResolve: any;
  let promoService: PromoService;
  let paymentsUtils: PaymentsUtils;

  let mockSmFindOneBy: any;
  let mockSmCreate: any;
  let mockSmSave: any;
  let mockSmUpdate: any;

  let mockHandleUserUpdates: any;
  let mockResolveOrCreate: any;
  let mockGetExpiry: ReturnType<typeof vi.fn>;
  let mockFindByEmail: ReturnType<typeof vi.fn>;
  let mockGetPayment: any;
  let mockEmit: any;
  let analyticsClient: AnalyticsClientService;
  let mockReportConversion: any;
  let mockReportRefund: any;
  let toltService: ToltService;

  let remnaUserResolver: RemnaUserResolverService;
  remnaUserResolver = {} as unknown as RemnaUserResolverService;
  const reportPurchase = vi.fn();
  const adConversions = { reportPurchase } as unknown as AdConversionsService;

  const ruPlan = (id: string, billingPeriod: number, basePrice: number): Plan => ({
    id,
    type: 'recurring',
    billingPeriod,
    basePrice,
    provider: 'yookassa',
    currency: 'RUB',
    providerPriceId: null,
    availableForPurchase: true,
    customData: {},
  });
  const planService = new PlanService({
    find: async () => [
      ruPlan('ru-30', 30, 599),
      ruPlan('ru-180', 180, 1500),
      { ...ruPlan('ru-trial', 3, 79), type: 'one_time' },
      ruPlan('ru-week', 7, 150),
    ],
  } as never);

  /** Rebuild the service — the IP allowlist is snapshotted in the constructor. */
  const makeService = () =>
    new YookassaService(
      yooKassaProvider,
      yookassaPaymentRepo,
      savedMethodRepo,
      paymentStatusService,
      eventEmitter,
      paymentsUtils,
      promoService,
      analyticsClient,
      toltService,
      remnaUserResolver,
      planService,
      adConversions,
    );

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NODE_ENV = 'test';
    // Validation runs in every environment now — allow the localhost IP used in tests.
    process.env.YOOKASSA_PAYMENT_VALID_IP_ADDRESS = JSON.stringify(['127.0.0.1/32']);

    mockYkUpdate = vi.fn();
    mockYkFindOneBy = vi.fn().mockResolvedValue({
      userId: 1000,
      selectedPeriod: 30,
      telegramId: 42,
    });
    mockYkCount = vi.fn().mockResolvedValue(0);
    mockYkFind = vi.fn().mockResolvedValue([]);
    mockYkCreate = vi.fn((data: any) => data);
    mockYkSave = vi.fn(async (v: any) => v);
    yookassaPaymentRepo = {
      update: mockYkUpdate,
      findOneBy: mockYkFindOneBy,
      count: mockYkCount,
      find: mockYkFind,
      create: mockYkCreate,
      save: mockYkSave,
    } as unknown as Repository<YookassaPayment>;

    mockSmFindOneBy = vi.fn();
    mockSmCreate = vi.fn((data: any) => data);
    mockSmSave = vi.fn(async (v: any) => v);
    mockSmUpdate = vi.fn();
    mockSmFind = vi.fn().mockResolvedValue([]);
    mockSmDelete = vi.fn().mockResolvedValue({ affected: 1 });
    savedMethodRepo = {
      findOneBy: mockSmFindOneBy,
      create: mockSmCreate,
      save: mockSmSave,
      update: mockSmUpdate,
      find: mockSmFind,
      delete: mockSmDelete,
    } as unknown as Repository<SavedPaymentMethod>;

    // Default: API confirms the payment status matches the webhook claim.
    mockGetPayment = vi.fn().mockResolvedValue({ status: 'succeeded' });
    mockProviderCreate = vi.fn().mockResolvedValue({
      id: 'pay_new',
      status: 'pending',
      description: 'Jungle VPN',
      confirmation: { type: 'redirect', confirmation_url: 'https://yookassa.test/confirm' },
    });
    yooKassaProvider = {
      getPayment: mockGetPayment,
      create: mockProviderCreate,
    } as unknown as YooKassaProvider;

    mockPromoResolve = vi.fn().mockResolvedValue({ code: 'WELCOME' });
    promoService = { resolve: mockPromoResolve } as unknown as PromoService;

    paymentsUtils = {
      getExtraDevicePriceRUB: vi.fn(() => '150'),
    } as unknown as PaymentsUtils;

    mockHandleUserUpdates = vi.fn().mockResolvedValue({ success: true });
    mockResolveOrCreate = vi.fn().mockResolvedValue(null);
    // Early renewals and promo days push the expiry past paidAt + period.
    mockGetExpiry = vi.fn().mockResolvedValue(new Date('2026-02-05T00:00:00.000Z'));
    mockFindByEmail = vi.fn().mockResolvedValue(null);
    remnaUserResolver = {
      findByEmail: mockFindByEmail,
      resolveOrCreate: mockResolveOrCreate,
      getExpiry: mockGetExpiry,
    } as unknown as RemnaUserResolverService;
    paymentStatusService = {
      handleUserUpdates: mockHandleUserUpdates,
    } as unknown as PaymentStatusService;

    mockEmit = vi.fn();
    eventEmitter = {
      emit: mockEmit,
    } as unknown as EventEmitter2;

    analyticsClient = {
      track: vi.fn().mockResolvedValue(undefined),
    } as unknown as AnalyticsClientService;

    mockReportConversion = vi.fn().mockResolvedValue(undefined);
    mockReportRefund = vi.fn().mockResolvedValue(undefined);
    toltService = {
      reportConversion: mockReportConversion,
      reportRefund: mockReportRefund,
    } as unknown as ToltService;

    service = makeService();
  });

  afterEach(() => {
    delete process.env.YOOKASSA_PAYMENT_VALID_IP_ADDRESS;
  });

  // ─────────────────────────────────────────────────────────
  // handleWebhook
  // ─────────────────────────────────────────────────────────
  describe('handleWebhook', () => {
    it('processes payment.succeeded and updates DB + notifies bot', async () => {
      mockSmFindOneBy.mockResolvedValue(null); // no existing record

      const payload = makeSucceededPayload();
      await service.handleWebhook(payload, '127.0.0.1');

      expect(mockYkUpdate).toHaveBeenCalledWith(
        'pay_1',
        expect.objectContaining({
          status: 'succeeded',
          url: null,
          paidAt: expect.any(Date),
        }),
      );
      expect(mockHandleUserUpdates).toHaveBeenCalledWith(
        expect.objectContaining({
          selectedPeriod: 30,
          userId: 1000,
          promo: expect.objectContaining({ provider: 'yookassa' }),
        }),
      );
      expect(mockEmit).toHaveBeenCalledWith(
        WebhookEventEnum['payment.succeeded'],
        expect.objectContaining({ userId: 1000, provider: 'yookassa', selectedPeriod: 30 }),
      );
    });

    it('routes payment.canceled to handlePaymentCanceled, not handleUserUpdates', async () => {
      // API must confirm the canceled status so the status-check passes.
      mockGetPayment.mockResolvedValue({ status: 'canceled' });

      const payload: any = {
        type: 'notification',
        event: 'payment.canceled',
        object: { id: 'pay_x', status: 'canceled' },
      };

      await service.handleWebhook(payload, '127.0.0.1');

      // status update is persisted but subscription logic is NOT triggered
      expect(mockYkUpdate).toHaveBeenCalledWith('pay_x', { status: 'canceled', url: null });
      expect(mockHandleUserUpdates).not.toHaveBeenCalled();
      // no cancellation_details in payload → no event emitted
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it('does NOT emit SUCCEEDED when paymentStatusService returns { success: false }', async () => {
      mockSmFindOneBy.mockResolvedValue(null);
      mockHandleUserUpdates.mockResolvedValue({ success: false });

      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(mockYkUpdate).toHaveBeenCalled();
      expect(mockEmit).not.toHaveBeenCalledWith(
        WebhookEventEnum['payment.succeeded'],
        expect.anything(),
      );
    });

    it('does NOT stamp paidAt when handleUserUpdates throws — preserves YooKassa retry path', async () => {
      mockSmFindOneBy.mockResolvedValue(null);
      mockHandleUserUpdates.mockRejectedValue(new Error('remnawave timeout'));

      await expect(service.handleWebhook(makeSucceededPayload(), '127.0.0.1')).rejects.toThrow(
        'remnawave timeout',
      );

      // DB must NOT be updated — paidAt remaining null lets YooKassa's retry re-enter
      // instead of being locked out by the idempotency check forever.
      expect(mockYkUpdate).not.toHaveBeenCalled();
      expect(mockEmit).not.toHaveBeenCalled();
    });

    describe('isFirstPayment detection', () => {
      it('emits payment.succeeded with isFirstPayment true when no prior succeeded payments exist', async () => {
        mockYkCount.mockResolvedValue(0);

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockEmit).toHaveBeenCalledWith(
          WebhookEventEnum['payment.succeeded'],
          expect.objectContaining({ isFirstPayment: true }),
        );
      });

      it('emits payment.succeeded with isFirstPayment false when prior succeeded payments exist', async () => {
        mockYkCount.mockResolvedValue(2);

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockEmit).toHaveBeenCalledWith(
          WebhookEventEnum['payment.succeeded'],
          expect.objectContaining({ isFirstPayment: false }),
        );
      });

      it('includes isFirstPayment in the emitted payment.succeeded event', async () => {
        mockYkCount.mockResolvedValue(0);

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockEmit).toHaveBeenCalledWith(
          WebhookEventEnum['payment.succeeded'],
          expect.objectContaining({ isFirstPayment: true }),
        );
      });
    });

    // Tolt has no native YooKassa integration, so RUB conversions reach the
    // affiliate program only by being reported from here.
    describe('affiliate reporting', () => {
      it('reports the settled charge to Tolt', async () => {
        mockYkFindOneBy.mockResolvedValue({
          userId: 1000,
          selectedPeriod: 3,
          telegramId: 42,
          amount: '1500.00',
          purpose: 'subscription',
          paidAt: null,
        });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockReportConversion).toHaveBeenCalledWith({
          userId: 1000,
          provider: 'yookassa',
          chargeId: 'pay_1',
          amount: 1500,
          currency: 'RUB',
          period: 3,
          purpose: 'subscription',
        });
      });

      it('does not report when fulfilment failed — no subscription, no commission', async () => {
        mockHandleUserUpdates.mockResolvedValue({ success: false });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockReportConversion).not.toHaveBeenCalled();
      });

      it('does not report a replayed webhook, which would pay the partner twice', async () => {
        mockYkFindOneBy.mockResolvedValue({
          userId: 1000,
          selectedPeriod: 30,
          telegramId: 42,
          amount: '599.00',
          paidAt: new Date(),
        });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockReportConversion).not.toHaveBeenCalled();
      });

      it('forwards the record purpose so the reporter can apply its own rules', async () => {
        mockYkFindOneBy.mockResolvedValue({
          userId: 1000,
          selectedPeriod: 30,
          telegramId: 42,
          amount: '599.00',
          purpose: 'subscription',
          paidAt: null,
        });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockReportConversion).toHaveBeenCalledWith(
          expect.objectContaining({ purpose: 'subscription' }),
        );
      });
    });

    describe('ad conversion reporting', () => {
      const pendingRecord = (overrides: Record<string, unknown> = {}) => ({
        userId: 1000,
        selectedPeriod: 3,
        telegramId: 42,
        amount: '1500.00',
        purpose: 'subscription',
        paidAt: null,
        ...overrides,
      });

      it('hands the paid subscription, with its ad click ids, over for ad platform reporting', async () => {
        mockYkFindOneBy.mockResolvedValue(pendingRecord());

        await service.handleWebhook(
          makeSucceededPayload({
            captured_at: '2026-10-19T09:00:00.000Z',
            metadata: { email: 'example@mail.com', gclid: 'g-1' },
          }),
          '127.0.0.1',
        );

        expect(reportPurchase).toHaveBeenCalledWith({
          provider: 'yookassa',
          paymentId: 'pay_1',
          userId: 1000,
          paidAt: new Date('2026-10-19T09:00:00.000Z'),
          value: 1500,
          currency: 'RUB',
          metadata: { email: 'example@mail.com', gclid: 'g-1' },
          email: 'example@mail.com',
        });
      });

      it('hands nothing over for an extra device purchase', async () => {
        mockYkFindOneBy.mockResolvedValue(pendingRecord({ purpose: 'extra_device' }));

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(reportPurchase).not.toHaveBeenCalled();
      });

      it('hands nothing over when fulfilment failed', async () => {
        mockYkFindOneBy.mockResolvedValue(pendingRecord());
        mockHandleUserUpdates.mockResolvedValue({ success: false });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(reportPurchase).not.toHaveBeenCalled();
      });

      it('hands nothing over for a replayed webhook', async () => {
        mockYkFindOneBy.mockResolvedValue(pendingRecord({ paidAt: new Date() }));

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(reportPurchase).not.toHaveBeenCalled();
      });
    });

    // `paidAt` — not `status` — is the idempotency stamp. An autopayment row is
    // written with status='succeeded' straight from YooKassa's synchronous
    // response, but the subscription is only extended here, by the webhook.
    // Guarding on status alone silently swallowed every renewal.
    describe('idempotency stamp', () => {
      it('extends the subscription for an autopayment already marked succeeded but unstamped', async () => {
        mockYkFindOneBy.mockResolvedValue({
          userId: 1000,
          selectedPeriod: 30,
          telegramId: 42,
          status: 'succeeded',
          paidAt: null,
        });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockHandleUserUpdates).toHaveBeenCalledTimes(1);
      });

      it('ignores a replay of a payment that was already stamped', async () => {
        mockYkFindOneBy.mockResolvedValue({
          userId: 1000,
          selectedPeriod: 30,
          telegramId: 42,
          status: 'succeeded',
          paidAt: new Date(),
        });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockHandleUserUpdates).not.toHaveBeenCalled();
        expect(mockYkUpdate).not.toHaveBeenCalled();
      });

      // The stamp alone decides. Were status and paidAt ever to drift apart,
      // skipping is the safe direction — a missed extension is recoverable on
      // YooKassa's next retry, a double extension is not.
      it('ignores a stamped record even when its status never reached succeeded', async () => {
        mockYkFindOneBy.mockResolvedValue({
          userId: 1000,
          selectedPeriod: 30,
          telegramId: 42,
          status: 'pending',
          paidAt: new Date(),
        });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockHandleUserUpdates).not.toHaveBeenCalled();
      });

      it('processes a pending record on first delivery', async () => {
        mockYkFindOneBy.mockResolvedValue({
          userId: 1000,
          selectedPeriod: 30,
          telegramId: 42,
          status: 'pending',
          paidAt: null,
        });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockHandleUserUpdates).toHaveBeenCalledTimes(1);
      });
    });
  });

  // ─────────────────────────────────────────────────────────
  // payment_error reporting
  // ─────────────────────────────────────────────────────────
  describe('payment_error reporting', () => {
    const paymentErrors = () =>
      vi
        .mocked(analyticsClient.track)
        .mock.calls.map(([event]) => event)
        .filter((event) => event.event === 'payment_error');

    it('reports a settled payment whose subscription was not extended', async () => {
      mockHandleUserUpdates.mockResolvedValue({ success: false });

      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(paymentErrors()).toEqual([
        expect.objectContaining({
          kind: 'subscription_not_extended',
          provider: 'yookassa',
          userId: 1000,
          paymentId: 'pay_1',
        }),
      ]);
    });

    it('reports a settled payment with no record to extend from', async () => {
      mockYkFindOneBy.mockResolvedValue(null);
      vi.useFakeTimers();
      const pending = service.handleWebhook(makeSucceededPayload(), '127.0.0.1');
      await vi.runAllTimersAsync();
      await pending;
      vi.useRealTimers();

      expect(paymentErrors()).toEqual([
        expect.objectContaining({
          kind: 'subscription_not_extended',
          userId: null,
          paymentId: 'pay_1',
        }),
      ]);
    });

    it('reports an extension that throws, with the error as the reason, and still rethrows', async () => {
      mockHandleUserUpdates.mockRejectedValue(new Error('remnawave timeout'));

      await expect(service.handleWebhook(makeSucceededPayload(), '127.0.0.1')).rejects.toThrow(
        'remnawave timeout',
      );

      expect(paymentErrors()).toContainEqual(
        expect.objectContaining({
          kind: 'subscription_extension_failed',
          userId: 1000,
          paymentId: 'pay_1',
          reason: 'remnawave timeout',
        }),
      );
    });

    it('reports a replayed succeeded webhook as a duplicate payment', async () => {
      mockYkFindOneBy.mockResolvedValue({
        userId: 1000,
        selectedPeriod: 30,
        paidAt: new Date(),
      });

      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(paymentErrors()).toEqual([
        expect.objectContaining({ kind: 'duplicate_payment', userId: 1000, paymentId: 'pay_1' }),
      ]);
    });

    it('reports any webhook failure with the webhook event and reason, then rethrows', async () => {
      mockGetPayment.mockResolvedValue({ status: 'pending' });

      await expect(service.handleWebhook(makeSucceededPayload(), '127.0.0.1')).rejects.toThrow(
        BadRequestException,
      );

      expect(paymentErrors()).toEqual([
        expect.objectContaining({
          kind: 'webhook_failed',
          userId: null,
          paymentId: 'pay_1',
          webhookEvent: 'payment.succeeded',
          reason: expect.stringContaining('status mismatch'),
        }),
      ]);
    });

    it('reports nothing for a successfully processed payment', async () => {
      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(paymentErrors()).toEqual([]);
    });
  });

  // ─────────────────────────────────────────────────────────
  // activatePaymentMethod (exercised via handleWebhook)
  // ─────────────────────────────────────────────────────────
  describe('save payment method flow', () => {
    it('saves a new payment method, deactivates previous ones, and emits METHOD_SAVED', async () => {
      mockSmFindOneBy.mockResolvedValue(null); // no existing record

      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      // Previous active methods deactivated
      expect(mockSmUpdate).toHaveBeenCalledWith(
        { userId: 1000, isActive: true },
        { isActive: false },
      );

      expect(mockSmCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 1000,
          provider: 'yookassa',
          paymentMethodId: 'pm_1',
          paymentMethodType: 'bank_card',
          title: 'Visa 1234',
          isActive: true,
          card: expect.objectContaining({
            last4: '1234',
            expiryMonth: '12',
            expiryYear: '2030',
            cardType: 'Visa',
          }),
        }),
      );
      expect(mockSmSave).toHaveBeenCalled();
      expect(mockEmit).toHaveBeenCalledWith(
        WebhookEventEnum['payment.succeeded'],
        expect.objectContaining({
          userId: 1000,
          provider: 'yookassa',
          selectedPeriod: 30,
        }),
      );
    });

    it('does not save a second row when the paymentMethodId already exists', async () => {
      mockSmFindOneBy.mockResolvedValue({
        id: 'existing',
        paymentMethodId: 'pm_1',
        isActive: true,
      });

      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(mockSmCreate).not.toHaveBeenCalled();
      expect(mockSmSave).not.toHaveBeenCalled();
    });

    describe('subscription details', () => {
      const paidAt = '2026-01-01T00:00:00.000Z';
      const subscriptionRecord = {
        userId: 1000,
        selectedPeriod: 30,
        telegramId: 42,
        purpose: 'subscription',
        amount: '199',
        currency: 'RUB',
        description: 'Jungle VPN',
      };
      const expectedDetails = {
        productName: 'JungleVPN Подписка',
        amount: 199,
        currency: 'RUB',
        billingPeriod: 30,
        renewsAt: new Date('2026-02-04T00:00:00.000Z'),
        status: 'active',
      };

      // Autopayment charges 24 hours before access ends, so that is the next payment.
      it('dates the next payment 24 hours before the extended access ends', async () => {
        mockYkFindOneBy.mockResolvedValue(subscriptionRecord);
        mockSmFindOneBy.mockResolvedValue(null);

        await service.handleWebhook(makeSucceededPayload({ captured_at: paidAt }), '127.0.0.1');

        expect(mockGetExpiry).toHaveBeenCalledWith(1000);
        expect(mockSmCreate).toHaveBeenCalledWith(
          expect.objectContaining({ renewsAt: new Date('2026-02-04T00:00:00.000Z') }),
        );
      });

      it.each([
        ['the panel lookup fails', () => mockGetExpiry.mockRejectedValue(new Error('panel down'))],
        ['the panel has no such user', () => mockGetExpiry.mockResolvedValue(null)],
      ])('falls back to the paid period less 24 hours when %s', async (_, arrange) => {
        arrange();
        mockYkFindOneBy.mockResolvedValue(subscriptionRecord);
        mockSmFindOneBy.mockResolvedValue(null);

        await service.handleWebhook(makeSucceededPayload({ captured_at: paidAt }), '127.0.0.1');

        expect(mockSmCreate).toHaveBeenCalledWith(
          expect.objectContaining({ renewsAt: new Date('2026-01-30T00:00:00.000Z') }),
        );
      });

      // A first-payment promo discounts one charge only; the profile page must
      // show the price the next renewal will actually charge.
      it('stores the full plan price, not a promo-discounted amount, as the renewal amount', async () => {
        mockYkFindOneBy.mockResolvedValue({
          ...subscriptionRecord,
          amount: '539.10',
          promoCode: 'WELLCOME_10',
        });
        mockSmFindOneBy.mockResolvedValue(null);

        await service.handleWebhook(makeSucceededPayload({ captured_at: paidAt }), '127.0.0.1');

        expect(mockSmCreate).toHaveBeenCalledWith(expect.objectContaining({ amount: 599 }));
      });

      it('stores what the charge was for on a new row, so the profile page can show it', async () => {
        mockYkFindOneBy.mockResolvedValue(subscriptionRecord);
        mockSmFindOneBy.mockResolvedValue(null);

        await service.handleWebhook(makeSucceededPayload({ captured_at: paidAt }), '127.0.0.1');

        expect(mockSmCreate).toHaveBeenCalledWith(expect.objectContaining(expectedDetails));
      });

      it('moves the details forward when a renewal reuses the stored method', async () => {
        mockYkFindOneBy.mockResolvedValue(subscriptionRecord);
        mockSmFindOneBy.mockResolvedValue({
          id: 'existing',
          paymentMethodId: 'pm_1',
          isActive: true,
        });

        await service.handleWebhook(makeSucceededPayload({ captured_at: paidAt }), '127.0.0.1');

        expect(mockSmUpdate).toHaveBeenCalledWith({ id: 'existing' }, expectedDetails);
      });

      it('revives a terminated row when the user pays again with the same method', async () => {
        mockYkFindOneBy.mockResolvedValue(subscriptionRecord);
        mockSmFindOneBy.mockResolvedValue({
          id: 'existing',
          paymentMethodId: 'pm_1',
          isActive: false,
          status: 'terminated',
        });

        await service.handleWebhook(makeSucceededPayload({ captured_at: paidAt }), '127.0.0.1');

        expect(mockSmUpdate).toHaveBeenCalledWith(
          { userId: 1000, isActive: true },
          { isActive: false },
        );
        expect(mockSmUpdate).toHaveBeenCalledWith(
          { id: 'existing' },
          { ...expectedDetails, isActive: true },
        );
      });

      it('leaves the subscription details alone for a payment that is not a subscription', async () => {
        mockYkFindOneBy.mockResolvedValue({ ...subscriptionRecord, purpose: 'extra_device' });
        mockSmFindOneBy.mockResolvedValue({
          id: 'existing',
          paymentMethodId: 'pm_1',
          isActive: true,
        });

        await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

        expect(mockSmUpdate).not.toHaveBeenCalled();
        expect(mockGetExpiry).not.toHaveBeenCalled();
      });
    });

    // A trial is a one-off purchase: saving the card would renew it as one.
    it('never saves the payment method used to buy a one-time trial', async () => {
      mockYkFindOneBy.mockResolvedValue({ userId: 1000, selectedPeriod: 3, telegramId: 42 });

      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(mockSmCreate).not.toHaveBeenCalled();
    });

    it('saves the payment method for a recurring 7 day plan, which is not a trial', async () => {
      mockSmFindOneBy.mockResolvedValue(null);
      mockYkFindOneBy.mockResolvedValue({ userId: 1000, selectedPeriod: 7, telegramId: 42 });

      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(mockSmCreate).toHaveBeenCalled();
    });

    it('skips saving when payment_method.saved is false', async () => {
      const payload = makeSucceededPayload();
      (payload.object.payment_method as { saved: boolean }).saved = false;

      await service.handleWebhook(payload, '127.0.0.1');

      expect(mockSmFindOneBy).not.toHaveBeenCalled();
      expect(mockSmCreate).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────
  // Validators
  // ─────────────────────────────────────────────────────────
  describe('isValidNotificationEvent', () => {
    it('accepts known events', () => {
      expect(service.isValidNotificationEvent('payment.succeeded')).toBe(true);
      expect(service.isValidNotificationEvent('payment.canceled')).toBe(true);
      expect(service.isValidNotificationEvent('payment.waiting_for_capture')).toBe(true);
    });

    it('rejects unknown events', () => {
      expect(service.isValidNotificationEvent('payment.unknown')).toBe(false);
      expect(service.isValidNotificationEvent('')).toBe(false);
    });
  });

  describe('isValidWebhookPayload', () => {
    it('accepts a well-formed payload', () => {
      expect(service.isValidWebhookPayload(makeSucceededPayload() as any)).toBe(true);
    });

    it('rejects payload without object', () => {
      expect(
        service.isValidWebhookPayload({ type: 'notification', event: 'payment.succeeded' } as any),
      ).toBe(false);
    });

    it('rejects wrong type', () => {
      expect(
        service.isValidWebhookPayload({
          ...makeSucceededPayload(),
          type: 'other',
        } as any),
      ).toBe(false);
    });

    it('rejects unknown events', () => {
      expect(
        service.isValidWebhookPayload({
          ...makeSucceededPayload(),
          event: 'bogus',
        } as any),
      ).toBe(false);
    });
  });

  describe('isIPRangeValid', () => {
    beforeEach(() => {
      process.env.YOOKASSA_PAYMENT_VALID_IP_ADDRESS = JSON.stringify([
        '185.71.76.0/27',
        '185.71.77.0/27',
      ]);
      service = makeService();
    });

    afterEach(() => {
      delete process.env.YOOKASSA_PAYMENT_VALID_IP_ADDRESS;
    });

    it('returns true for an IP inside the allowed CIDR', async () => {
      expect(await service.isIPRangeValid('185.71.76.1')).toBe(true);
    });

    it('returns false for an IP outside the allowed CIDR', async () => {
      expect(await service.isIPRangeValid('8.8.8.8')).toBe(false);
    });
  });

  // Tolt has no YooKassa integration, so a refunded rouble charge only reverses
  // its commission if we tell it to.
  describe('refund.succeeded', () => {
    beforeEach(() => {
      mockYkFindOneBy.mockResolvedValue({
        id: 'pay_1',
        userId: 1000,
        selectedPeriod: 30,
        amount: '200.00',
        paidAt: new Date(),
      });
      // The payment API is the authority on how much has been returned.
      mockGetPayment.mockResolvedValue({
        status: 'succeeded',
        amount: { value: '200.00', currency: 'RUB' },
        refunded_amount: { value: '200.00', currency: 'RUB' },
      });
    });

    it('reverses the commission for the refunded charge', async () => {
      await service.handleWebhook(makeRefundPayload(), '127.0.0.1');

      expect(mockReportRefund).toHaveBeenCalledWith({ chargeId: 'pay_1', isPartial: false });
    });

    it('records the refund for analytics, keyed to the payment’s user', async () => {
      await service.handleWebhook(makeRefundPayload(), '127.0.0.1');

      expect(analyticsClient.track).toHaveBeenCalledWith({
        event: 'payment_refunded',
        userId: 1000,
        provider: 'yookassa',
        isPartial: false,
        amount: '200.00',
        currency: 'RUB',
      });
    });

    it('flags a partial refund in the analytics event too', async () => {
      mockGetPayment.mockResolvedValue({
        status: 'succeeded',
        amount: { value: '200.00', currency: 'RUB' },
        refunded_amount: { value: '50.00', currency: 'RUB' },
      });

      await service.handleWebhook(makeRefundPayload({ amount: { value: '50.00' } }), '127.0.0.1');

      expect(analyticsClient.track).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'payment_refunded', isPartial: true }),
      );
    });

    it('flags a partial refund, which must not void the whole commission', async () => {
      mockGetPayment.mockResolvedValue({
        status: 'succeeded',
        amount: { value: '200.00', currency: 'RUB' },
        refunded_amount: { value: '50.00', currency: 'RUB' },
      });

      await service.handleWebhook(makeRefundPayload({ amount: { value: '50.00' } }), '127.0.0.1');

      expect(mockReportRefund).toHaveBeenCalledWith({ chargeId: 'pay_1', isPartial: true });
    });

    it('resolves the payment by payment_id, not the refund id', async () => {
      await service.handleWebhook(makeRefundPayload(), '127.0.0.1');
      expect(mockYkFindOneBy).toHaveBeenCalledWith({ id: 'pay_1' });
    });

    it('ignores a refund for a payment we have no record of', async () => {
      mockYkFindOneBy.mockResolvedValue(null);

      await service.handleWebhook(makeRefundPayload(), '127.0.0.1');

      expect(mockReportRefund).not.toHaveBeenCalled();
      expect(analyticsClient.track).not.toHaveBeenCalledWith(
        expect.objectContaining({ event: 'payment_refunded' }),
      );
    });

    // YooKassa has been seen to return a payment without amount fields; a
    // missing total must read as "nothing refunded" and never be reported as a
    // partial refund, which would leave part of the commission standing.
    it('treats a payment with no amount fields as a full reversal', async () => {
      mockGetPayment.mockResolvedValue({ status: 'succeeded' });

      await service.handleWebhook(makeRefundPayload(), '127.0.0.1');

      expect(mockReportRefund).toHaveBeenCalledWith({ chargeId: 'pay_1', isPartial: false });
    });

    it('treats a payment with no refunded_amount as a full reversal', async () => {
      mockGetPayment.mockResolvedValue({
        status: 'succeeded',
        amount: { value: '200.00', currency: 'RUB' },
      });

      await service.handleWebhook(makeRefundPayload(), '127.0.0.1');

      expect(mockReportRefund).toHaveBeenCalledWith({ chargeId: 'pay_1', isPartial: false });
    });

    it('does not extend or alter the subscription', async () => {
      await service.handleWebhook(makeRefundPayload(), '127.0.0.1');
      expect(mockHandleUserUpdates).not.toHaveBeenCalled();
    });

    it('still rejects a refund webhook from an unauthorized IP', async () => {
      await expect(service.handleWebhook(makeRefundPayload(), '8.8.8.8')).rejects.toThrow();
      expect(mockReportRefund).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────
  // Query methods
  // ─────────────────────────────────────────────────────────
  describe('getActiveSavedMethods', () => {
    it('returns only the user’s active YooKassa methods, newest first', async () => {
      const methods = [{ id: 'sm-2' }, { id: 'sm-1' }];
      mockSmFind.mockResolvedValue(methods);

      await expect(service.getActiveSavedMethods(1000)).resolves.toBe(methods);
      expect(mockSmFind).toHaveBeenCalledWith({
        where: { userId: 1000, isActive: true, provider: 'yookassa' },
        order: { createdAt: 'DESC' },
      });
    });

    it('returns an empty list for a user who has saved nothing', async () => {
      mockSmFind.mockResolvedValue([]);

      await expect(service.getActiveSavedMethods(999999)).resolves.toEqual([]);
    });
  });

  describe('listPayments', () => {
    it('returns every payment, newest first', async () => {
      const payments = [{ id: 'pay_2' }, { id: 'pay_1' }];
      mockYkFind.mockResolvedValue(payments);

      await expect(service.listPayments()).resolves.toBe(payments);
      expect(mockYkFind).toHaveBeenCalledWith({ order: { createdAt: 'DESC' } });
    });
  });

  describe('getPaymentById', () => {
    it('returns the payment when it exists', async () => {
      const payment = { id: 'pay_1' };
      mockYkFindOneBy.mockResolvedValue(payment);

      await expect(service.getPaymentById('pay_1')).resolves.toBe(payment);
      expect(mockYkFindOneBy).toHaveBeenCalledWith({ id: 'pay_1' });
    });

    it('raises 404 rather than returning null for an unknown id', async () => {
      mockYkFindOneBy.mockResolvedValue(null);

      await expect(service.getPaymentById('pay_missing')).rejects.toThrow(NotFoundException);
      await expect(service.getPaymentById('pay_missing')).rejects.toThrow(
        'Yookassa payment pay_missing not found',
      );
    });
  });

  describe('getPaymentStatusForUser', () => {
    it('reports the live status from YooKassa rather than the stored one', async () => {
      mockYkFindOneBy.mockResolvedValue({ id: 'pay_1', userId: 1000, status: 'pending' });
      mockGetPayment.mockResolvedValue({ status: 'canceled' });

      await expect(service.getPaymentStatusForUser('pay_1', 1000)).resolves.toEqual({
        id: 'pay_1',
        status: 'canceled',
      });
    });

    it('falls back to the stored status when YooKassa cannot be reached', async () => {
      mockYkFindOneBy.mockResolvedValue({ id: 'pay_1', userId: 1000, status: 'succeeded' });
      mockGetPayment.mockRejectedValue(new Error('yookassa down'));

      await expect(service.getPaymentStatusForUser('pay_1', 1000)).resolves.toEqual({
        id: 'pay_1',
        status: 'succeeded',
      });
    });

    it("hides another user's payment behind the same 404 as an unknown id", async () => {
      mockYkFindOneBy.mockResolvedValue({ id: 'pay_1', userId: 999, status: 'succeeded' });

      await expect(service.getPaymentStatusForUser('pay_1', 1000)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockGetPayment).not.toHaveBeenCalled();
    });

    it('raises 404 for an unknown id', async () => {
      mockYkFindOneBy.mockResolvedValue(null);

      await expect(service.getPaymentStatusForUser('pay_missing', 1000)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─────────────────────────────────────────────────────────
  // createPaymentSession
  // ─────────────────────────────────────────────────────────
  describe('createPaymentSession', () => {
    const baseDto = (overrides: Partial<any> = {}): any => ({
      userId: 1000,
      telegramId: 42,
      planId: 'ru-30',
      ...overrides,
    });

    beforeEach(() => {
      process.env.PAYMENT_DESCRIPTION = 'Jungle VPN';
      process.env.RETURN_URL_BOT = 'https://t.me/jungle_bot';
    });

    afterEach(() => {
      delete process.env.PAYMENT_DESCRIPTION;
      delete process.env.RETURN_URL_BOT;
    });

    it('returns the id and confirmation url the user is sent to', async () => {
      await expect(service.createPaymentSession(baseDto())).resolves.toEqual({
        id: 'pay_new',
        url: 'https://yookassa.test/confirm',
      });
    });

    it("charges the chosen plan's price", async () => {
      await service.createPaymentSession(baseDto({ planId: 'ru-180' }));

      expect(mockProviderCreate).toHaveBeenCalledWith(
        expect.objectContaining({ amount: { value: '1500', currency: 'RUB' } }),
      );
      expect(mockYkCreate).toHaveBeenCalledWith(expect.objectContaining({ selectedPeriod: 180 }));
    });

    it('stamps the ad click ids into the payment metadata, for reporting the paid purchase', async () => {
      await service.createPaymentSession(baseDto({ adClicks: { gclid: 'g-1', msclkid: 'ms-1' } }));

      expect(mockProviderCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({ gclid: 'g-1', msclkid: 'ms-1' }),
        }),
      );
    });

    it('never forwards the ad click ids to YooKassa as a request field', async () => {
      await service.createPaymentSession(baseDto({ adClicks: { gclid: 'g-1' } }));

      expect(mockProviderCreate.mock.calls[0][0]).not.toHaveProperty('adClicks');
    });

    it('never forwards our plan id to YooKassa', async () => {
      await service.createPaymentSession(baseDto());

      expect(mockProviderCreate.mock.calls[0][0]).not.toHaveProperty('planId');
    });

    it('refuses a plan not on sale at YooKassa before charging anything', async () => {
      await expect(service.createPaymentSession(baseDto({ planId: 'nope' }))).rejects.toThrow(
        BadRequestException,
      );
      expect(mockProviderCreate).not.toHaveBeenCalled();
    });

    // `capture: true` means the funds settle immediately rather than being held
    // for a two-stage capture we never perform.
    it('asks YooKassa to capture immediately and confirm by redirect', async () => {
      await service.createPaymentSession(baseDto());

      expect(mockProviderCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          capture: true,
          description: 'Jungle VPN',
          confirmation: { type: 'redirect', return_url: 'https://t.me/jungle_bot' },
        }),
      );
    });

    it('honours a caller-supplied redirect return url over the bot default', async () => {
      await service.createPaymentSession(
        baseDto({ confirmation: { type: 'redirect', return_url: 'https://web.test/thanks' } }),
      );

      expect(mockProviderCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmation: { type: 'redirect', return_url: 'https://web.test/thanks' },
        }),
      );
    });

    // Only a redirect confirmation carries a return url; any other type falls
    // back to the bot so the user is never stranded after paying.
    it('falls back to the bot url when the confirmation is not a redirect', async () => {
      await service.createPaymentSession(baseDto({ confirmation: { type: 'embedded' } }));

      expect(mockProviderCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmation: { type: 'redirect', return_url: 'https://t.me/jungle_bot' },
        }),
      );
    });

    it('forwards the caller’s save_payment_method choice to YooKassa', async () => {
      await service.createPaymentSession(baseDto({ save_payment_method: true }));

      expect(mockProviderCreate).toHaveBeenCalledWith(
        expect.objectContaining({ save_payment_method: true }),
      );
    });

    it('persists the session as pending with no paidAt stamp', async () => {
      await service.createPaymentSession(baseDto());

      expect(mockYkCreate).toHaveBeenCalledWith({
        id: 'pay_new',
        url: 'https://yookassa.test/confirm',
        status: 'pending',
        amount: '599',
        currency: 'RUB',
        userId: 1000,
        telegramId: 42,
        selectedPeriod: 30,
        description: 'Jungle VPN',
        purpose: 'subscription',
        promoCode: null,
        paidAt: null,
      });
      expect(mockYkSave).toHaveBeenCalledTimes(1);
    });

    it('stores a null telegramId for a web checkout with no Telegram identity', async () => {
      await service.createPaymentSession(baseDto({ telegramId: undefined }));

      expect(mockYkCreate).toHaveBeenCalledWith(expect.objectContaining({ telegramId: null }));
    });

    it('stores a null description when YooKassa echoes none back', async () => {
      mockProviderCreate.mockResolvedValue({
        id: 'pay_new',
        status: 'pending',
        confirmation: { type: 'redirect', confirmation_url: 'https://yookassa.test/confirm' },
      });

      await service.createPaymentSession(baseDto());

      expect(mockYkCreate).toHaveBeenCalledWith(expect.objectContaining({ description: null }));
    });

    // ── extra_device ───────────────────────────────────────
    // A one-off device slot has its own price and buys no subscription months.
    describe('extra device purchases', () => {
      it('uses the extra-device price and a zero period', async () => {
        await service.createPaymentSession(baseDto({ purpose: 'extra_device', planId: undefined }));

        expect(paymentsUtils.getExtraDevicePriceRUB).toHaveBeenCalled();
        expect(mockProviderCreate).toHaveBeenCalledWith(
          expect.objectContaining({ amount: { value: '150', currency: 'RUB' } }),
        );
        expect(mockYkCreate).toHaveBeenCalledWith(
          expect.objectContaining({ purpose: 'extra_device', selectedPeriod: 0 }),
        );
      });

      // Promos discount subscriptions, not device slots — a code passed here is
      // dropped rather than silently applied.
      it('ignores a promo code, which does not apply to device slots', async () => {
        await service.createPaymentSession(
          baseDto({ purpose: 'extra_device', promoCode: 'WELCOME' }),
        );

        expect(mockPromoResolve).not.toHaveBeenCalled();
        expect(mockYkCreate).toHaveBeenCalledWith(expect.objectContaining({ promoCode: null }));
      });
    });

    // ── promo validation ───────────────────────────────────
    // Validated at checkout so the user learns immediately that a code is bad,
    // rather than after being charged.
    describe('promo codes', () => {
      it('validates the code against the user and period before charging', async () => {
        await service.createPaymentSession(
          baseDto({ promoCode: 'welcome', userStatus: 'ACTIVE', planId: 'ru-180' }),
        );

        expect(mockPromoResolve).toHaveBeenCalledWith('welcome', {
          userId: 1000,
          userStatus: 'ACTIVE',
          selectedPeriod: 180,
        });
      });

      it('charges the price less a percentage promo', async () => {
        mockPromoResolve.mockResolvedValue({ type: 'percentage', percent: 10 });

        await service.createPaymentSession(baseDto({ promoCode: 'WELLCOME_10' }));

        expect(mockProviderCreate).toHaveBeenCalledWith(
          expect.objectContaining({ amount: { value: '539.10', currency: 'RUB' } }),
        );
      });

      it('charges the full price for a promo that adds days instead', async () => {
        mockPromoResolve.mockResolvedValue({ type: 'bonus_months', days: 7 });

        await service.createPaymentSession(baseDto({ promoCode: 'FREE7' }));

        expect(mockProviderCreate).toHaveBeenCalledWith(
          expect.objectContaining({ amount: { value: '599', currency: 'RUB' } }),
        );
      });

      it('stores the discounted amount with the payment', async () => {
        mockPromoResolve.mockResolvedValue({ type: 'percentage', percent: 10 });

        await service.createPaymentSession(baseDto({ promoCode: 'WELLCOME_10' }));

        expect(mockYkCreate).toHaveBeenCalledWith(expect.objectContaining({ amount: '539.10' }));
      });

      it('stores the code normalized, so redemption is not case sensitive', async () => {
        await service.createPaymentSession(baseDto({ promoCode: '  welcome  ' }));

        expect(mockYkCreate).toHaveBeenCalledWith(
          expect.objectContaining({ promoCode: 'WELCOME' }),
        );
      });

      it('stores no code when none was supplied', async () => {
        await service.createPaymentSession(baseDto());

        expect(mockPromoResolve).not.toHaveBeenCalled();
        expect(mockYkCreate).toHaveBeenCalledWith(expect.objectContaining({ promoCode: null }));
      });

      it('ignores an empty code rather than validating it', async () => {
        await service.createPaymentSession(baseDto({ promoCode: '' }));

        expect(mockPromoResolve).not.toHaveBeenCalled();
        expect(mockYkCreate).toHaveBeenCalledWith(expect.objectContaining({ promoCode: null }));
      });

      it('rejects an invalid code with a 400 carrying the reason', async () => {
        mockPromoResolve.mockRejectedValue(new PromoInvalidError('Promo expired', 'expired'));

        const err = await service
          .createPaymentSession(baseDto({ promoCode: 'OLD' }))
          .catch((e) => e);

        expect(err).toBeInstanceOf(BadRequestException);
        expect(err.message).toBe('Promo expired');
        expect(mockProviderCreate).not.toHaveBeenCalled();
      });

      // A database outage is not the user's fault — it must not be reported as
      // a bad promo code.
      it('lets an unexpected promo failure surface as itself, not a 400', async () => {
        mockPromoResolve.mockRejectedValue(new Error('promo db down'));

        await expect(
          service.createPaymentSession(baseDto({ promoCode: 'WELCOME' })),
        ).rejects.toThrow('promo db down');
        expect(mockProviderCreate).not.toHaveBeenCalled();
      });
    });

    // The anonymous RU checkout knows its payer by email alone.
    describe('promo codes on the anonymous checkout', () => {
      const publicDto = () =>
        baseDto({
          userId: null,
          telegramId: undefined,
          email: 'payer@test.com',
          promoCode: 'welcome',
          userStatus: undefined,
        });

      it('validates the code against the account behind the email and records it', async () => {
        mockFindByEmail.mockResolvedValue(500);
        mockPromoResolve.mockResolvedValue({ type: 'percentage', percent: 10 });

        await service.createPaymentSession(publicDto());

        expect(mockFindByEmail).toHaveBeenCalledWith('payer@test.com');
        expect(mockPromoResolve).toHaveBeenCalledWith('welcome', {
          userId: 500,
          selectedPeriod: 30,
        });
        expect(mockYkCreate).toHaveBeenCalledWith(
          expect.objectContaining({ promoCode: 'WELCOME', amount: '539.10', userId: null }),
        );
      });

      it('validates the code for a payer who has no account yet', async () => {
        await service.createPaymentSession(publicDto());

        expect(mockPromoResolve).toHaveBeenCalledWith('welcome', {
          userId: undefined,
          selectedPeriod: 30,
        });
        expect(mockYkCreate).toHaveBeenCalledWith(
          expect.objectContaining({ promoCode: 'WELCOME' }),
        );
      });

      it('says what a code does for the chosen plan, without creating a payment', async () => {
        mockFindByEmail.mockResolvedValue(500);
        mockPromoResolve.mockResolvedValue({ type: 'bonus_months', days: 30 });

        const result = await service.checkPublicPromoCode({
          email: 'payer@test.com',
          planId: 'ru-180',
          promoCode: '  welcome ',
        });

        expect(result).toEqual({ code: 'WELCOME', effect: { type: 'bonus_months', days: 30 } });
        expect(mockPromoResolve).toHaveBeenCalledWith('  welcome ', {
          userId: 500,
          selectedPeriod: 180,
        });
        expect(mockProviderCreate).not.toHaveBeenCalled();
      });

      it('names why a code was refused, so the checkout can say it in the payer’s language', async () => {
        mockPromoResolve.mockRejectedValue(
          new PromoInvalidError('Only for new users', 'not_new_user'),
        );

        const err = await service
          .checkPublicPromoCode({ email: 'payer@test.com', planId: 'ru-30', promoCode: 'NEW' })
          .catch((e) => e);

        expect(err).toBeInstanceOf(BadRequestException);
        expect(err.getResponse()).toEqual({
          code: PROMO_CODE_INVALID_CODE,
          message: 'Only for new users',
          promoError: 'not_new_user',
        });
      });
    });

    // ── external failures ──────────────────────────────────
    describe('YooKassa failures', () => {
      it('propagates a create failure without persisting a half-made session', async () => {
        mockProviderCreate.mockRejectedValue(new Error('YooKassa unavailable'));

        await expect(service.createPaymentSession(baseDto())).rejects.toThrow(
          'YooKassa unavailable',
        );
        expect(mockYkSave).not.toHaveBeenCalled();
      });

      // Without a URL there is nowhere to send the user, so the session is
      // useless and must not be stored as if it were payable.
      it('fails when the response carries no confirmation url', async () => {
        mockProviderCreate.mockResolvedValue({
          id: 'pay_new',
          status: 'pending',
          confirmation: { type: 'redirect' },
        });

        await expect(service.createPaymentSession(baseDto())).rejects.toThrow(
          'YooKassa did not return a confirmation URL for payment pay_new',
        );
        expect(mockYkSave).not.toHaveBeenCalled();
      });

      it('fails when the response confirmation is not a redirect', async () => {
        mockProviderCreate.mockResolvedValue({
          id: 'pay_new',
          status: 'pending',
          confirmation: { type: 'embedded', confirmation_token: 'tok' },
        });

        await expect(service.createPaymentSession(baseDto())).rejects.toThrow(
          'YooKassa did not return a confirmation URL',
        );
      });

      it('fails when the response carries no confirmation object at all', async () => {
        mockProviderCreate.mockResolvedValue({ id: 'pay_new', status: 'pending' });

        await expect(service.createPaymentSession(baseDto())).rejects.toThrow(
          'YooKassa did not return a confirmation URL',
        );
      });
    });
  });

  // ─────────────────────────────────────────────────────────
  // handlePaymentSucceeded — record lookup
  // ─────────────────────────────────────────────────────────
  describe('webhook arriving before the record is committed', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Drive a webhook through the 1.5 s retry pause. */
    const runWithRetryPause = async (payload = makeSucceededPayload()) => {
      const pending = service.handleWebhook(payload, '127.0.0.1');
      await vi.advanceTimersByTimeAsync(1_500);
      return pending;
    };

    // An autopayment can settle synchronously, so YooKassa's webhook may beat
    // our own INSERT. One retry after 1.5 s covers the write propagation gap.
    it('finds the record on a second lookup and fulfils the payment', async () => {
      mockYkFindOneBy
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ userId: 1000, selectedPeriod: 30, paidAt: null });

      await runWithRetryPause();

      expect(mockYkFindOneBy).toHaveBeenCalledTimes(2);
      expect(mockHandleUserUpdates).toHaveBeenCalledTimes(1);
    });

    // An orphaned payment means the customer was charged with nothing to
    // fulfil — it is logged for manual recovery rather than silently retried
    // forever, and must never extend a subscription we cannot attribute.
    it('gives up after the retry when no record ever appears', async () => {
      mockYkFindOneBy.mockResolvedValue(null);

      await runWithRetryPause();

      expect(mockYkFindOneBy).toHaveBeenCalledTimes(2);
      expect(mockHandleUserUpdates).not.toHaveBeenCalled();
      expect(mockResolveOrCreate).toHaveBeenCalled();
      expect(mockYkUpdate).not.toHaveBeenCalled();
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it('does not forward a bare inviter id when it creates the payer account', async () => {
      mockYkFindOneBy.mockResolvedValue(null);

      await runWithRetryPause(
        makeSucceededPayload({ metadata: { email: 'example@mail.com', inviterId: '5' } }),
      );

      expect(mockResolveOrCreate).toHaveBeenCalledWith(undefined, 'example@mail.com');
    });

    it('does not fulfil a record with no userId to attribute it to', async () => {
      mockYkFindOneBy.mockResolvedValue({ userId: null, selectedPeriod: 30, paidAt: null });

      await runWithRetryPause();

      expect(mockHandleUserUpdates).not.toHaveBeenCalled();
    });

    // Without a period there is nothing to extend by; 0 is a valid period
    // (extra device) and must not be confused with a missing one.
    it('does not fulfil a record with no selectedPeriod', async () => {
      mockYkFindOneBy.mockResolvedValue({ userId: 1000, selectedPeriod: null, paidAt: null });

      await runWithRetryPause();

      expect(mockHandleUserUpdates).not.toHaveBeenCalled();
    });

    it('fulfils an extra-device record whose period is legitimately zero', async () => {
      mockYkFindOneBy.mockResolvedValue({
        userId: 1000,
        selectedPeriod: 0,
        purpose: 'extra_device',
        amount: '150',
        paidAt: null,
      });

      await runWithRetryPause();

      expect(mockHandleUserUpdates).toHaveBeenCalledWith(
        expect.objectContaining({ selectedPeriod: 0, purpose: 'extra_device' }),
      );
    });
  });

  describe('handlePaymentSucceeded side effects', () => {
    it('stamps paidAt from YooKassa’s capture time when it reports one', async () => {
      const payload = makeSucceededPayload({ captured_at: '2026-03-04T10:00:00Z' });

      await service.handleWebhook(payload, '127.0.0.1');

      expect(mockYkUpdate).toHaveBeenCalledWith(
        'pay_1',
        expect.objectContaining({ paidAt: new Date('2026-03-04T10:00:00Z') }),
      );
    });

    // Clearing the URL retires a confirmation link that would otherwise stay
    // clickable after the payment has already settled.
    it('clears the confirmation url once the payment settles', async () => {
      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(mockYkUpdate).toHaveBeenCalledWith('pay_1', expect.objectContaining({ url: null }));
    });

    it('records the settlement for analytics as a non-autopayment', async () => {
      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(analyticsClient.track).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'payment_succeeded',
          userId: 1000,
          provider: 'yookassa',
          isAutoPayment: false,
        }),
      );
    });

    // YooKassa sends the same webhook for a renewal it charged off a saved
    // method; the metadata the autopayment set is what tells the two apart.
    it('records a renewal charged off a saved method as an autopayment', async () => {
      await service.handleWebhook(
        makeSucceededPayload({ metadata: { userId: '1000', autopayment: 'true' } }),
        '127.0.0.1',
      );

      expect(analyticsClient.track).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'payment_succeeded', isAutoPayment: true }),
      );
    });

    // The payer picks the method on YooKassa's own page, so the webhook is the
    // only place that knows whether they paid by card, SBP or SberPay.
    it.each([
      'bank_card',
      'sbp',
      'sberbank',
    ])('records how the payer paid (%s) for analytics', async (type) => {
      await service.handleWebhook(
        makeSucceededPayload({ payment_method: { type, id: 'pm_x', saved: false } }),
        '127.0.0.1',
      );

      expect(analyticsClient.track).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'payment_succeeded', paymentMethodType: type }),
      );
    });

    it('records no payment method when YooKassa does not report one', async () => {
      await service.handleWebhook(makeSucceededPayload({ payment_method: undefined }), '127.0.0.1');

      expect(analyticsClient.track).toHaveBeenCalledWith(
        expect.not.objectContaining({ paymentMethodType: expect.anything() }),
      );
    });

    it('records the purpose and settled amount so revenue and extra-device sales are queryable', async () => {
      mockYkFindOneBy.mockResolvedValue({
        userId: 1000,
        selectedPeriod: 30,
        telegramId: 42,
        amount: '599',
        purpose: 'subscription',
        paidAt: null,
      });

      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(analyticsClient.track).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'payment_succeeded',
          purpose: 'subscription',
          amount: '599',
          currency: 'RUB',
        }),
      );
    });

    // Saving is best effort: a failure here must not stop the subscription
    // being extended or the affiliate being paid.
    it('still completes the payment when storing the method fails', async () => {
      mockSmFindOneBy.mockResolvedValue(null);
      mockSmSave.mockRejectedValue(new Error('unique violation'));

      await expect(
        service.handleWebhook(makeSucceededPayload(), '127.0.0.1'),
      ).resolves.toBeUndefined();

      expect(mockEmit).toHaveBeenCalledWith(
        WebhookEventEnum['payment.succeeded'],
        expect.anything(),
      );
      expect(mockReportConversion).toHaveBeenCalled();
    });

    it('stores a non-card method without card details', async () => {
      mockSmFindOneBy.mockResolvedValue(null);
      const payload = makeSucceededPayload({
        payment_method: { type: 'sbp', id: 'pm_sbp', saved: true, title: 'SBP' },
      });

      await service.handleWebhook(payload, '127.0.0.1');

      expect(mockSmCreate).toHaveBeenCalledWith(
        expect.objectContaining({ paymentMethodType: 'sbp', card: null }),
      );
    });

    it('stores a null title when YooKassa returns none', async () => {
      mockSmFindOneBy.mockResolvedValue(null);
      const payload = makeSucceededPayload({
        payment_method: { type: 'yoo_money', id: 'pm_ym', saved: true },
      });

      await service.handleWebhook(payload, '127.0.0.1');

      expect(mockSmCreate).toHaveBeenCalledWith(expect.objectContaining({ title: null }));
    });

    it('records the saved method for analytics', async () => {
      mockSmFindOneBy.mockResolvedValue(null);

      await service.handleWebhook(makeSucceededPayload(), '127.0.0.1');

      expect(analyticsClient.track).toHaveBeenCalledWith({
        event: 'payment_method_saved',
        userId: 1000,
        provider: 'yookassa',
        paymentId: 'pm_1',
        methodType: 'bank_card',
      });
    });

    it('skips storing a method when the payload carries none', async () => {
      const payload = makeSucceededPayload({ payment_method: undefined });

      await service.handleWebhook(payload, '127.0.0.1');

      expect(mockSmCreate).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────
  // handlePaymentCanceled
  // ─────────────────────────────────────────────────────────
  describe('payment.canceled', () => {
    const makeCanceledPayload = (overrides: Partial<any> = {}): any => ({
      type: 'notification',
      event: 'payment.canceled',
      object: {
        id: 'pay_1',
        status: 'canceled',
        cancellation_details: { reason: 'insufficient_funds', party: 'payment_network' },
        ...overrides,
      },
    });

    beforeEach(() => {
      mockGetPayment.mockResolvedValue({ status: 'canceled' });
      mockYkFindOneBy.mockResolvedValue({
        id: 'pay_1',
        userId: 1000,
        selectedPeriod: 30,
        status: 'pending',
        paidAt: null,
      });
      // Default: the user pays manually and has already paid before.
      mockSmFindOneBy.mockResolvedValue(null);
      mockYkCount.mockResolvedValue(2);
    });

    it('notifies a returning customer whose renewal was declined', async () => {
      await service.handleWebhook(makeCanceledPayload(), '127.0.0.1');

      expect(mockEmit).toHaveBeenCalledWith(WebhookEventEnum['payment.canceled'], {
        userId: 1000,
        provider: 'yookassa',
        selectedPeriod: 30,
        reason: 'insufficient_funds',
      });
      expect(analyticsClient.track).toHaveBeenCalledWith({
        event: 'payment_failed',
        userId: 1000,
        provider: 'yookassa',
        paymentId: 'pay_1',
        reason: 'insufficient_funds',
      });
    });

    it('reports the period as 0 when the record carries none', async () => {
      mockYkFindOneBy.mockResolvedValue({
        id: 'pay_1',
        userId: 1000,
        selectedPeriod: null,
        status: 'pending',
        paidAt: null,
      });

      await service.handleWebhook(makeCanceledPayload(), '127.0.0.1');

      expect(mockEmit).toHaveBeenCalledWith(
        WebhookEventEnum['payment.canceled'],
        expect.objectContaining({ selectedPeriod: 0 }),
      );
    });

    it('reports an unknown reason when cancellation_details names none', async () => {
      await service.handleWebhook(
        makeCanceledPayload({ cancellation_details: { party: 'yoo_kassa' } }),
        '127.0.0.1',
      );

      expect(analyticsClient.track).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'payment_failed', reason: 'unknown' }),
      );
    });

    it('marks the payment canceled and retires its confirmation url', async () => {
      await service.handleWebhook(makeCanceledPayload(), '127.0.0.1');

      expect(mockYkUpdate).toHaveBeenCalledWith('pay_1', { status: 'canceled', url: null });
    });

    // A cancel arriving after a successful capture is stale. Acting on it would
    // tell a paying customer their payment failed.
    it('ignores a late cancel for a payment that already succeeded', async () => {
      mockYkFindOneBy.mockResolvedValue({
        id: 'pay_1',
        userId: 1000,
        selectedPeriod: 30,
        status: 'succeeded',
        paidAt: new Date(),
      });

      await service.handleWebhook(makeCanceledPayload(), '127.0.0.1');

      expect(mockYkUpdate).not.toHaveBeenCalled();
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it('ignores a late cancel that names no reason', async () => {
      mockYkFindOneBy.mockResolvedValue({
        id: 'pay_1',
        userId: 1000,
        selectedPeriod: 30,
        status: 'succeeded',
        paidAt: new Date(),
      });

      await service.handleWebhook(
        makeCanceledPayload({ cancellation_details: undefined }),
        '127.0.0.1',
      );

      expect(mockYkUpdate).not.toHaveBeenCalled();
      expect(mockEmit).not.toHaveBeenCalled();
    });

    // Succeeded-but-unstamped is an autopayment row awaiting fulfilment, not a
    // settled payment — a genuine cancel for it must still be recorded.
    it('acts on a cancel for a succeeded row that was never stamped', async () => {
      mockYkFindOneBy.mockResolvedValue({
        id: 'pay_1',
        userId: 1000,
        selectedPeriod: 30,
        status: 'succeeded',
        paidAt: null,
      });

      await service.handleWebhook(makeCanceledPayload(), '127.0.0.1');

      expect(mockYkUpdate).toHaveBeenCalledWith('pay_1', { status: 'canceled', url: null });
    });

    it('records the cancellation even for a payment we have no record of', async () => {
      mockYkFindOneBy.mockResolvedValue(null);

      await service.handleWebhook(makeCanceledPayload(), '127.0.0.1');

      expect(mockYkUpdate).toHaveBeenCalledWith('pay_1', { status: 'canceled', url: null });
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it('sends no notification when YooKassa gives no cancellation reason', async () => {
      await service.handleWebhook(
        makeCanceledPayload({ cancellation_details: undefined }),
        '127.0.0.1',
      );

      expect(mockYkUpdate).toHaveBeenCalled();
      expect(mockEmit).not.toHaveBeenCalled();
    });

    // ── duplicate-notification guards ──────────────────────

    // YooKassa redelivers a webhook it thinks went unanswered. The record is
    // already canceled by then, so reporting again would count one failure twice.
    it('ignores a redelivered cancel for a payment it already marked canceled', async () => {
      mockYkFindOneBy.mockResolvedValue({
        id: 'pay_1',
        userId: 1000,
        selectedPeriod: 30,
        status: 'canceled',
        paidAt: null,
      });

      await service.handleWebhook(makeCanceledPayload(), '127.0.0.1');

      expect(analyticsClient.track).not.toHaveBeenCalled();
      expect(mockEmit).not.toHaveBeenCalled();
    });

    // AutopaymentService has already emitted its own failure event for this
    // charge; emitting again would notify the customer twice.
    it('stays silent for a charge made against a stored method', async () => {
      const payload = makeCanceledPayload({
        payment_method: { type: 'bank_card', id: 'pm_1', saved: true },
      });

      await service.handleWebhook(payload, '127.0.0.1');

      expect(mockEmit).not.toHaveBeenCalled();
      expect(mockYkUpdate).toHaveBeenCalled();
    });

    it('still notifies when the payload’s method was not a stored one', async () => {
      const payload = makeCanceledPayload({
        payment_method: { type: 'bank_card', id: 'pm_1', saved: false },
      });

      await service.handleWebhook(payload, '127.0.0.1');

      expect(mockEmit).toHaveBeenCalledWith(
        WebhookEventEnum['payment.canceled'],
        expect.anything(),
      );
    });

    // AutopaymentService will retry against the saved method and emit its own
    // failure event only once every retry is exhausted.
    it('stays silent while the user still has an active saved method to retry', async () => {
      mockSmFindOneBy.mockResolvedValue({ id: 'sm-1', userId: 1000, isActive: true });

      await service.handleWebhook(makeCanceledPayload(), '127.0.0.1');

      expect(mockSmFindOneBy).toHaveBeenCalledWith({ userId: 1000, isActive: true });
      expect(mockEmit).not.toHaveBeenCalled();
    });

    // Someone who has never paid has no subscription to lose, so a failed first
    // attempt is not worth a notification.
    it('stays silent when the user has never successfully paid', async () => {
      mockYkCount.mockResolvedValue(0);

      await service.handleWebhook(makeCanceledPayload(), '127.0.0.1');

      expect(mockYkCount).toHaveBeenCalledWith({
        where: { userId: 1000, status: 'succeeded' },
      });
      expect(mockEmit).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────
  // deletePaymentMethod
  // ─────────────────────────────────────────────────────────
  describe('deletePaymentMethod', () => {
    it('terminates a method belonging to the user, keeping its row', async () => {
      mockSmFindOneBy.mockResolvedValue({ id: 'sm-1', userId: 1000 });

      await expect(service.deletePaymentMethod('sm-1', 1000)).resolves.toBeUndefined();

      expect(mockSmUpdate).toHaveBeenCalledWith(
        { id: 'sm-1', userId: 1000 },
        { isActive: false, status: 'terminated' },
      );
      expect(mockSmDelete).not.toHaveBeenCalled();
    });

    // Scoping the lookup by userId is what stops one user deleting another's
    // card by guessing its id.
    it('raises 404 for a method that is not the user’s, and changes nothing', async () => {
      mockSmFindOneBy.mockResolvedValue(null);

      await expect(service.deletePaymentMethod('sm-1', 1001)).rejects.toThrow(NotFoundException);
      expect(mockSmFindOneBy).toHaveBeenCalledWith({ id: 'sm-1', userId: 1001 });
      expect(mockSmUpdate).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────
  // validateWebhookPayload
  // ─────────────────────────────────────────────────────────
  describe('validateWebhookPayload', () => {
    it('rejects a webhook from an unauthorized IP before touching the database', async () => {
      await expect(service.handleWebhook(makeSucceededPayload(), '8.8.8.8')).rejects.toThrow(
        'Webhook request from unauthorized IP: 8.8.8.8',
      );
      expect(mockYkFindOneBy).not.toHaveBeenCalled();
    });

    it('accepts a request whose forwarded-for chain contains an allowed IP', async () => {
      await expect(
        service.handleWebhook(makeSucceededPayload(), '8.8.8.8, 127.0.0.1'),
      ).resolves.toBeUndefined();
    });

    it('rejects a structurally invalid payload', async () => {
      await expect(
        service.handleWebhook({ type: 'notification', event: 'bogus' } as any, '127.0.0.1'),
      ).rejects.toThrow('Invalid webhook payload structure');
    });

    // The webhook body is attacker-controllable; only YooKassa's own API is
    // trusted to say whether a payment really succeeded.
    it('rejects a payload whose status the API does not confirm', async () => {
      mockGetPayment.mockResolvedValue({ status: 'pending' });

      await expect(service.handleWebhook(makeSucceededPayload(), '127.0.0.1')).rejects.toThrow(
        'Payment status mismatch for pay_1: webhook=succeeded, API=pending',
      );
      expect(mockHandleUserUpdates).not.toHaveBeenCalled();
    });

    it('propagates an API failure rather than trusting the webhook body', async () => {
      mockGetPayment.mockRejectedValue(new Error('YooKassa unreachable'));

      await expect(service.handleWebhook(makeSucceededPayload(), '127.0.0.1')).rejects.toThrow(
        'YooKassa unreachable',
      );
      expect(mockHandleUserUpdates).not.toHaveBeenCalled();
    });

    // A refund's object.id is the refund, not a payment, so there is nothing to
    // look up under it — the underlying payment is verified in the handler.
    it('does not cross-check the status of a refund notification', async () => {
      mockYkFindOneBy.mockResolvedValue(null);

      await service.handleWebhook(makeRefundPayload(), '127.0.0.1');

      expect(mockGetPayment).not.toHaveBeenCalled();
    });

    it('ignores a well-formed event it has no handler for', async () => {
      mockGetPayment.mockResolvedValue({ status: 'waiting_for_capture' });

      await service.handleWebhook(
        {
          type: 'notification',
          event: 'payment.waiting_for_capture',
          object: { id: 'pay_1', status: 'waiting_for_capture' },
        } as any,
        '127.0.0.1',
      );

      expect(mockYkUpdate).not.toHaveBeenCalled();
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it('accepts refund.succeeded as a known event', () => {
      expect(service.isValidNotificationEvent('refund.succeeded')).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────
  // IP allowlist normalization
  // ─────────────────────────────────────────────────────────
  describe('IP allowlist normalization', () => {
    /** Rebuild the service against a specific allowlist. */
    const withAllowlist = (ips: string[]) => {
      process.env.YOOKASSA_PAYMENT_VALID_IP_ADDRESS = JSON.stringify(ips);
      return makeService();
    };

    // YooKassa publishes its allowlist as a mix of bare addresses and CIDR
    // ranges; bare ones are widened to a single-host mask.
    it('treats a bare IPv4 address as a single host', async () => {
      const svc = withAllowlist(['77.75.153.0']);

      expect(await svc.isIPRangeValid('77.75.153.0')).toBe(true);
      expect(await svc.isIPRangeValid('77.75.153.1')).toBe(false);
    });

    it('treats a bare IPv6 address as a single host', async () => {
      const svc = withAllowlist(['2a02:5180::1']);

      expect(await svc.isIPRangeValid('2a02:5180::1')).toBe(true);
      expect(await svc.isIPRangeValid('2a02:5180::2')).toBe(false);
    });

    it('passes an already-masked range through unchanged', async () => {
      const svc = withAllowlist(['185.71.76.0/27']);

      expect(await svc.isIPRangeValid('185.71.76.5')).toBe(true);
    });

    it('accepts a request when any address in the forwarded chain matches', async () => {
      const svc = withAllowlist(['185.71.76.0/27']);

      expect(await svc.isIPRangeValid('203.0.113.9, 185.71.76.5')).toBe(true);
    });

    // Fail closed: an unconfigured allowlist must reject everything rather than
    // let any host post payment webhooks.
    it('rejects every address when no allowlist is configured', async () => {
      delete process.env.YOOKASSA_PAYMENT_VALID_IP_ADDRESS;
      const svc = makeService();

      expect(await svc.isIPRangeValid('185.71.76.5')).toBe(false);
    });
  });
});
