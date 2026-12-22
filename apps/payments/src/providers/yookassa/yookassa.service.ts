import * as process from 'node:process';
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { adClickMetadata } from '@payments/ad-conversions/ad-click-metadata';
import { AdConversionsService } from '@payments/ad-conversions/ad-conversions.service';
import { AnalyticsClientService } from '@payments/analytics/analytics-client.service';
import { RemnaUserResolverService } from '@payments/auth/remna-user-resolver.service';
import { PlanService } from '@payments/catalog/plan.service';
import { providerCurrency } from '@payments/catalog/plan-provider';
import { YooKassaProvider } from '@payments/providers/yookassa/yookassa.provider';
import { PaymentsUtils } from '@payments/utils/utils';
import { SavedPaymentMethod, YookassaPayment } from '@workspace/database';
import {
  type CheckYookassaPromoCodeDto,
  type CreateYookassaSessionDto,
  type IGeneralPayMethod,
  type IPaymentMethod,
  isBankCardPaymentMethod,
  isRefundNotification,
  isSavablePaymentMethod,
  type PaymentErrorEvent,
  type PaymentSession,
  Payments,
  type PaymentWebhookNotification,
  PROMO_CODE_INVALID_CODE,
  type PromoContext,
  type RefundWebhookNotification,
  WebhookEvent,
  WebhookEventEnum,
  type YookassaPromoCodeDto,
  type YookassaWebhookNotification,
} from '@workspace/types';
import { Repository } from 'typeorm';
import { PaymentStatusService } from '../../payment-status/payment-status.service';
import { discountedAmount } from '../../promo/promo.applier';
import { PromoInvalidError, PromoService } from '../../promo/promo.service';
import { normalizePromoCode } from '../../promo/promo-code';
import { ToltService } from '../../tolt/tolt.service';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const CIDRMatcher = require('cidr-matcher');

@Injectable()
export class YookassaService {
  private readonly logger = new Logger(YookassaService.name);
  private readonly validIpAddresses: string[] = JSON.parse(
    process.env.YOOKASSA_PAYMENT_VALID_IP_ADDRESS || '[]',
  );

  constructor(
    private readonly yooKassaProvider: YooKassaProvider,
    @InjectRepository(YookassaPayment)
    private readonly yookassaPaymentRepo: Repository<YookassaPayment>,
    @InjectRepository(SavedPaymentMethod)
    private readonly savedMethodRepo: Repository<SavedPaymentMethod>,
    private readonly paymentStatusService: PaymentStatusService,
    private readonly eventEmitter: EventEmitter2,
    private readonly paymentsUtils: PaymentsUtils,
    private readonly promoService: PromoService,
    private readonly analyticsClient: AnalyticsClientService,
    private readonly toltService: ToltService,
    private readonly remnaUserResolver: RemnaUserResolverService,
    private readonly planService: PlanService,
    private readonly adConversions: AdConversionsService,
  ) {}

  // ── Query methods ────────────────────────────────────────────────────────

  getActiveSavedMethods(userId: number): Promise<SavedPaymentMethod[]> {
    return this.savedMethodRepo.find({
      where: { userId, isActive: true, provider: 'yookassa' },
      order: { createdAt: 'DESC' },
    });
  }

  listPayments(): Promise<YookassaPayment[]> {
    return this.yookassaPaymentRepo.find({ order: { createdAt: 'DESC' } });
  }

  async getPaymentById(id: string): Promise<YookassaPayment> {
    const payment = await this.yookassaPaymentRepo.findOneBy({ id });
    if (!payment) throw new NotFoundException(`Yookassa payment ${id} not found`);
    return payment;
  }

  /**
   * Current status of one of the caller's own payments.
   *
   * Used by the post-payment return page to tell a completed payment from a
   * cancelled one — YooKassa redirects both to the same `return_url`, so the
   * status is the only discriminator. Reads live from YooKassa because our own
   * row only catches up when the webhook lands, which races the redirect;
   * falls back to the stored status if YooKassa is unreachable.
   *
   * A payment belonging to someone else is reported as missing, so payment ids
   * cannot be probed for existence.
   */
  async getPaymentStatusForUser(
    id: string,
    userId: number,
  ): Promise<{ id: string; status: Payments.PaymentStatus }> {
    const record = await this.yookassaPaymentRepo.findOneBy({ id });
    if (!record || record.userId !== userId) {
      throw new NotFoundException(`Yookassa payment ${id} not found`);
    }

    try {
      const { status } = await this.yooKassaProvider.getPayment(id);
      return { id, status };
    } catch (error) {
      this.logger.warn(`Could not read live status for payment ${id}, using stored status`, error);
      return { id, status: record.status as Payments.PaymentStatus };
    }
  }

  /**
   * Status of a payment by id alone, for the post-payment return page.
   *
   * The RU checkout is anonymous — the payer has no credential when YooKassa
   * sends them back — so the payment id is the only thing tying the browser to
   * the payment. It is an unguessable YooKassa uuid held by the tab that
   * started the checkout, and this answers with nothing but the status: no
   * user, no amount, no plan.
   */
  async getPublicPaymentStatus(
    id: string,
  ): Promise<{ id: string; status: Payments.PaymentStatus }> {
    const record = await this.yookassaPaymentRepo.findOneBy({ id });
    if (!record) throw new NotFoundException(`Yookassa payment ${id} not found`);

    try {
      const { status } = await this.yooKassaProvider.getPayment(id);
      return { id, status };
    } catch (error) {
      this.logger.warn(`Could not read live status for payment ${id}, using stored status`, error);
      return { id, status: record.status as Payments.PaymentStatus };
    }
  }

  // ── Session creation ────────────────────────────────────────────────────

  async createPaymentSession(dto: CreateYookassaSessionDto): Promise<PaymentSession> {
    const {
      userId,
      telegramId,
      purpose = 'subscription',
      promoCode,
      userStatus,
      metadata,
      planId,
      adClicks,
      ...paymentFields
    } = dto;

    const plan =
      purpose === 'extra_device'
        ? null
        : await this.planService.getForCheckout(
            planId ?? '',
            'yookassa',
            providerCurrency('yookassa'),
          );
    const selectedPeriod = plan?.billingPeriod ?? 0;

    // Validate any promo up front so the user gets immediate feedback. Only
    // subscription payments carry promos; the binding check is at fulfillment.
    const validatedPromo =
      purpose !== 'extra_device' && promoCode
        ? await this.validatePromoOrThrow(promoCode, {
            userId: userId ?? (await this.findPayerByEmail(dto.email)),
            userStatus,
            selectedPeriod,
          })
        : null;
    const validatedPromoCode = validatedPromo?.code ?? null;

    const amountValue = plan
      ? formatRoubles(
          validatedPromo ? discountedAmount(plan.basePrice, validatedPromo.effect) : plan.basePrice,
          plan.basePrice,
        )
      : this.paymentsUtils.getExtraDevicePriceRUB();

    const request: Payments.CreatePaymentRequest = {
      ...paymentFields,
      amount: {
        value: amountValue,
        currency: 'RUB',
      },
      metadata: {
        email: dto.email,
        userId: userId?.toString() ?? undefined,
        ...(dto.inviterId != null && { inviterId: String(dto.inviterId) }),
        ...adClickMetadata(adClicks),
      },
      description: process.env.PAYMENT_DESCRIPTION,
      capture: true,
      confirmation: {
        type: 'redirect',
        return_url:
          dto.confirmation?.type === 'redirect'
            ? dto.confirmation.return_url
            : process.env.RETURN_URL_BOT,
      },
    };

    const payment = await this.yooKassaProvider.create(request);
    const confirmationUrl = this.extractConfirmationUrl(payment);

    if (!confirmationUrl) {
      throw new InternalServerErrorException(
        `YooKassa did not return a confirmation URL for payment ${payment.id}`,
      );
    }

    const record = this.yookassaPaymentRepo.create({
      id: payment.id,
      url: confirmationUrl,
      status: payment.status,
      amount: request.amount.value,
      currency: 'RUB',
      userId,
      telegramId: telegramId ?? null,
      selectedPeriod,
      description: payment.description ?? null,
      purpose,
      promoCode: validatedPromoCode,
      paidAt: null,
    });
    await this.yookassaPaymentRepo.save(record);

    this.logger.log(`Created Yookassa payment session ${payment.id} for user ${userId}`);
    return { id: payment.id, url: confirmationUrl };
  }

  /** What `promoCode` does for this payer on this plan, or a 400 saying why it does nothing. */
  async checkPublicPromoCode({
    email,
    planId,
    promoCode,
  }: CheckYookassaPromoCodeDto): Promise<YookassaPromoCodeDto> {
    const plan = await this.planService.getForCheckout(
      planId,
      'yookassa',
      providerCurrency('yookassa'),
    );
    return this.validatePromoOrThrow(promoCode, {
      userId: await this.findPayerByEmail(email),
      selectedPeriod: plan.billingPeriod,
    });
  }

  /** The account behind a payer's email; undefined when there is none yet. */
  private async findPayerByEmail(email: string | undefined): Promise<number | undefined> {
    if (!email) return undefined;
    return (await this.remnaUserResolver.findByEmail(email)) ?? undefined;
  }

  /** Validate a promo code at checkout; returns the normalized code or throws 400. */
  private async validatePromoOrThrow(
    code: string,
    ctx: PromoContext,
  ): Promise<YookassaPromoCodeDto> {
    try {
      const effect = await this.promoService.resolve(code, ctx);
      return { code: normalizePromoCode(code), effect };
    } catch (err) {
      if (err instanceof PromoInvalidError) {
        throw new BadRequestException({
          code: PROMO_CODE_INVALID_CODE,
          message: err.message,
          promoError: err.code,
        });
      }
      throw err;
    }
  }

  // ── Webhook handling ────────────────────────────────────────────────────

  async handleWebhook(payload: YookassaWebhookNotification, ip: string) {
    try {
      await this.routeWebhook(payload, ip);
    } catch (err: unknown) {
      await this.reportPaymentError({
        kind: 'webhook_failed',
        userId: null,
        paymentId: payload?.object?.id ?? null,
        webhookEvent: payload?.event,
        reason: errorMessage(err),
      });
      throw err;
    }
  }

  private async routeWebhook(payload: YookassaWebhookNotification, ip: string): Promise<void> {
    await this.validateWebhookPayload(payload, ip);

    if (isRefundNotification(payload)) {
      await this.handleRefundSucceeded(payload);
      return;
    }

    const paymentPayload = payload as PaymentWebhookNotification;
    switch (payload.event) {
      case WebhookEventEnum['payment.succeeded']:
        await this.handlePaymentSucceeded(paymentPayload);
        break;
      case WebhookEventEnum['payment.canceled']:
        await this.handlePaymentCanceled(paymentPayload);
        break;
    }
  }

  /**
   * Reverses the affiliate commission when a charge is refunded.
   *
   * Only the affiliate side is touched — revoking the subscription time itself
   * is a separate concern and deliberately not done here.
   *
   * Partial refunds are detected from the payment's own `refunded_amount`
   * rather than this refund's amount, because several partial refunds can add
   * up to a full one and only the running total says which case this is.
   */
  async handleRefundSucceeded(payload: RefundWebhookNotification): Promise<void> {
    const { payment_id, id } = payload.object;

    const record = await this.yookassaPaymentRepo.findOneBy({ id: payment_id });
    if (!record?.userId) {
      this.logger.warn(`Refund ${id}: no record for payment ${payment_id} — nothing to reverse`);
      return;
    }

    const payment = await this.yooKassaProvider.getPayment(payment_id);
    const paid = Number(payment.amount?.value ?? 0);
    const refunded = Number(payment.refunded_amount?.value ?? 0);
    const isPartial = refunded > 0 && paid > 0 && refunded < paid;

    this.logger.log(
      `Refund ${id} for payment ${payment_id}: ${refunded} of ${paid} ${payment.amount?.currency ?? 'RUB'} returned`,
    );

    await this.analyticsClient.track({
      event: 'payment_refunded',
      userId: record.userId,
      provider: 'yookassa',
      isPartial,
      amount: payment.refunded_amount?.value,
      currency: payment.amount?.currency ?? 'RUB',
    });

    await this.toltService.reportRefund({ chargeId: payment_id, isPartial });
  }

  async handlePaymentSucceeded(payload: PaymentWebhookNotification): Promise<void> {
    const { payment_method, id, status, captured_at, metadata } = payload.object;

    const emailFromMetadata = metadata?.email;
    const userIdFromMetadata = metadata?.userId;

    if (!emailFromMetadata && !userIdFromMetadata) {
      throw new Error(`Yookassa transaction ${id} has no email or userId in metadata`);
    }

    // Single-retry lookup: autopayments can return status=succeeded synchronously
    // from YooKassa, meaning the webhook may arrive before the initiating service
    // has committed the DB record. A 1.5 s pause covers the write propagation gap
    // without meaningfully delaying normal webhook delivery.
    let record = await this.yookassaPaymentRepo.findOneBy({ id });
    if (!record) {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      record = await this.yookassaPaymentRepo.findOneBy({ id });
    }

    const userId =
      record?.userId ??
      (await this.remnaUserResolver.resolveOrCreate(
        userIdFromMetadata?.toString(),
        emailFromMetadata?.toString(),
      ));

    if (!userId || record?.selectedPeriod == null) {
      this.logger.error(
        `Payment ${id}: no DB record found after retry — possible orphaned payment, manual recovery needed`,
      );
      await this.reportPaymentError({
        kind: 'subscription_not_extended',
        userId: userId ?? null,
        paymentId: id,
        reason: 'no payment record found after retry',
      });
      return;
    }

    if (record.paidAt) {
      this.logger.log(`Payment ${id} already processed — ignoring duplicate webhook`);
      await this.reportPaymentError({
        kind: 'duplicate_payment',
        userId,
        paymentId: id,
        reason: 'payment.succeeded redelivered for an already processed payment',
      });
      return;
    }

    // Count prior succeeded payments before stamping this one — the current record
    // is still pending at this point, so a count of 0 means this is the first payment.
    const priorSucceeded = await this.yookassaPaymentRepo.count({
      where: { userId, status: 'succeeded', purpose: 'subscription' },
    });
    const isFirstPayment = priorSucceeded === 0;

    const isTrialPayment = await this.planService.isTrial(
      'yookassa',
      record.selectedPeriod,
      providerCurrency('yookassa'),
    );

    // Extend subscription BEFORE writing the idempotency stamp.
    // If this throws, paidAt remains null so YooKassa's next retry will re-enter
    // and try again once remnawave recovers — rather than being locked out forever.
    const result = await this.paymentStatusService
      .handleUserUpdates({
        selectedPeriod: record.selectedPeriod,
        userId,
        purpose: record.purpose,
        promo: { code: record.promoCode, provider: 'yookassa', paymentId: record.id },
      })
      .catch(async (err: unknown) => {
        await this.reportPaymentError({
          kind: 'subscription_extension_failed',
          userId,
          paymentId: id,
          reason: errorMessage(err),
        });
        throw err;
      });

    const paidAt = captured_at ? new Date(captured_at) : new Date();
    await this.yookassaPaymentRepo.update(id, {
      status,
      userId,
      paidAt,
      url: null,
    });

    if (result.success) {
      this.eventEmitter.emit(WebhookEventEnum['payment.succeeded'], {
        userId,
        provider: 'yookassa',
        selectedPeriod: record.selectedPeriod,
        purpose: record.purpose,
        isFirstPayment,
      } satisfies Payments.PaymentSucceededEventPayload);

      await this.analyticsClient.track({
        event: 'payment_succeeded',
        userId,
        provider: 'yookassa',
        purpose: record.purpose,
        selectedPeriod: record.selectedPeriod,
        isFirstPayment,
        isAutoPayment: metadata?.autopayment === 'true',
        amount: record.amount,
        currency: 'RUB',
        ...(payment_method && { paymentMethodType: payment_method.type }),
      });

      if (
        payment_method &&
        isSavablePaymentMethod(payment_method) &&
        payment_method.saved &&
        !isTrialPayment
      ) {
        await this.activatePaymentMethod({
          userId,
          payment_method,
          details:
            record.purpose === 'subscription'
              ? subscriptionDetails(
                  record,
                  await this.nextPaymentAt(userId, record, paidAt),
                  await this.renewalAmount(record),
                )
              : null,
        });
      }

      // Report to the affiliate program. Tolt has no YooKassa integration, so
      // RUB revenue reaches it only from here — including renewals, since
      // autopayments settle through this same handler.
      //
      // Awaited rather than fired-and-forgotten so failures are logged in order
      // and the behaviour stays testable. Safe to block on: the call never
      // throws, and `paidAt` was stamped above, so even if YooKassa times out
      // waiting for us and redelivers, the replay guard drops the retry.
      await this.toltService.reportConversion({
        userId,
        provider: 'yookassa',
        chargeId: id,
        amount: Number(record.amount),
        currency: 'RUB',
        period: record.selectedPeriod,
        purpose: record.purpose,
      });

      if (record.purpose === 'subscription') {
        await this.adConversions.reportPurchase({
          provider: 'yookassa',
          paymentId: id,
          userId,
          paidAt,
          value: Number(record.amount),
          currency: 'RUB',
          metadata,
          email: emailFromMetadata?.toString(),
        });
      }
    } else {
      await this.reportPaymentError({
        kind: 'subscription_not_extended',
        userId,
        paymentId: id,
        reason: 'user not found when extending subscription',
      });
    }
  }

  async handlePaymentCanceled(payload: PaymentWebhookNotification): Promise<void> {
    const { id, status, cancellation_details, payment_method, metadata } = payload.object;

    const record = await this.yookassaPaymentRepo.findOneBy({ id });

    if (record?.status === 'succeeded' && record.paidAt !== null) {
      this.logger.warn(
        `Payment ${id} already succeeded — ignoring late canceled webhook (reason: ${cancellation_details?.reason ?? 'unknown'})`,
      );
      return;
    }

    // A redelivered webhook: this cancel was already handled, so acting on it
    // again would notify the customer and count the failure twice.
    if (record?.status === 'canceled') {
      this.logger.log(`Payment ${id} already canceled — ignoring duplicate webhook`);
      return;
    }

    await this.yookassaPaymentRepo.update(id, { status, url: null });

    if (!cancellation_details || !record) return;
    const userId = metadata?.userId ? Number(metadata.userId) : (record.userId ?? null);

    if (!userId) return;
    // Autopayment: payment_method.saved=true means this charge used a stored method.
    // AutopaymentService already emitted payment.autopayment_failed — skip duplicate.
    if (payment_method && isSavablePaymentMethod(payment_method) && payment_method.saved) {
      this.logger.log(
        `Payment ${id} canceled via autopayment — notification already sent by autopayment service`,
      );
      return;
    }

    // User has an active saved method: AutopaymentService will handle the retry and
    // will emit its own failure event if all retries are exhausted.
    const hasSavedMethod = await this.savedMethodRepo.findOneBy({
      userId,
      isActive: true,
    });

    if (hasSavedMethod) {
      this.logger.log(
        `Payment ${id} canceled but user ${record.userId} has an active saved method — skipping payment.canceled notification`,
      );
      return;
    }

    // First payment: user has never successfully paid — no failure notification.
    const priorSucceededCount = await this.yookassaPaymentRepo.count({
      where: { userId, status: 'succeeded' },
    });

    if (priorSucceededCount === 0) {
      this.logger.log(
        `Payment ${id} canceled on first attempt for user ${record.userId} — skipping notification`,
      );
      return;
    }

    this.eventEmitter.emit(WebhookEventEnum['payment.canceled'], {
      userId,
      provider: 'yookassa',
      selectedPeriod: record.selectedPeriod ?? 0,
      reason: cancellation_details.reason,
    } satisfies Payments.PaymentFailedEventPayload);

    await this.analyticsClient.track({
      event: 'payment_failed',
      userId,
      provider: 'yookassa',
      paymentId: id,
      reason: cancellation_details.reason ?? 'unknown',
    });
  }

  // ── Saved payment methods ───────────────────────────────────────────────

  async deletePaymentMethod(id: string, userId: number): Promise<void> {
    const method = await this.savedMethodRepo.findOneBy({ id, userId });
    if (!method) {
      throw new NotFoundException(`Saved payment method ${id} not found for user ${userId}`);
    }

    // Kept as a record, never deleted: a terminated method can never be charged again.
    await this.savedMethodRepo.update({ id, userId }, { isActive: false, status: 'terminated' });
    this.logger.log(`Terminated saved payment method ${id} for user ${userId}`);
  }

  /**
   * Activates a new payment method for a user.
   *
   * If `paymentMethodId` already exists (a renewal, or the user paying again
   * with a terminated method) its subscription details are refreshed instead
   * of a second row being saved. Deactivates any previously active methods
   * before saving or reviving one.
   * Errors are swallowed — this is best-effort and must not block webhook processing.
   */
  private async activatePaymentMethod({
    userId,
    payment_method,
    details,
  }: {
    userId: number;
    payment_method: IPaymentMethod & IGeneralPayMethod;
    details: SubscriptionDetails | null;
  }): Promise<void> {
    try {
      const existing = await this.savedMethodRepo.findOneBy({
        paymentMethodId: payment_method.id,
      });
      if (existing?.isActive) {
        if (details) await this.savedMethodRepo.update({ id: existing.id }, details);
        this.logger.log(`Payment method ${payment_method.id} already stored — details refreshed`);
        return;
      }

      await this.savedMethodRepo.update({ userId, isActive: true }, { isActive: false });

      if (existing) {
        await this.savedMethodRepo.update(
          { id: existing.id },
          { ...details, status: 'active', isActive: true },
        );
        this.logger.log(`Revived payment method ${payment_method.id} for user ${userId}`);
        return;
      }

      const card = isBankCardPaymentMethod(payment_method) ? payment_method.card : undefined;

      const method = this.savedMethodRepo.create({
        userId,
        provider: 'yookassa',
        paymentMethodId: payment_method.id,
        paymentMethodType: payment_method.type,
        title: payment_method.title ?? null,
        card: card
          ? {
              last4: card.last4,
              expiryMonth: card.expiry_month,
              expiryYear: card.expiry_year,
              cardType: card.card_type,
              first6: card.first6,
              issuerCountry: card.issuer_country,
            }
          : null,
        ...details,
        status: 'active',
        isActive: true,
      });

      await this.savedMethodRepo.save(method);

      await this.analyticsClient.track({
        event: 'payment_method_saved',
        userId,
        provider: 'yookassa',
        paymentId: payment_method.id,
        methodType: payment_method.type,
      });

      this.logger.log(
        `Activated payment method ${payment_method.id} (${payment_method.type}) for user ${userId}`,
      );
    } catch (err: any) {
      this.logger.error(`Failed to activate payment method for user ${userId}: ${err.message}`);
    }
  }

  /**
   * When autopayment will charge next: 24 hours before access ends. Read from
   * the panel once this payment has extended it, since an early renewal or a
   * promo pushes the expiry past the paid period; that period is the fallback.
   */
  /**
   * What the next renewal will charge. A promo discounts the one payment it was
   * used on, so the amount of that payment is not the renewal price; the plan's
   * configured price is (autopayment charges the same).
   */
  private async renewalAmount(record: YookassaPayment): Promise<number> {
    const paid = Number(record.amount);
    if (!record.promoCode) return paid;

    try {
      const plan = await this.planService.findForRenewal(
        'yookassa',
        record.selectedPeriod,
        providerCurrency('yookassa'),
      );
      return plan.basePrice;
    } catch (error) {
      this.logger.warn(`No plan price for renewal of payment ${record.id}: ${errorMessage(error)}`);
      return paid;
    }
  }

  private async nextPaymentAt(
    userId: number,
    record: YookassaPayment,
    paidAt: Date,
  ): Promise<Date> {
    const expiry = await this.remnaUserResolver.getExpiry(userId).catch((err: unknown) => {
      this.logger.warn(`Could not read expiry of user ${userId}: ${errorMessage(err)}`);
      return null;
    });
    const accessEndsAt = expiry ?? new Date(paidAt.getTime() + record.selectedPeriod * DAY_MS);
    return new Date(accessEndsAt.getTime() - DAY_MS);
  }

  // ── Webhook validation ──────────────────────────────────────────────────

  async validateWebhookPayload(payload: YookassaWebhookNotification, ip: string): Promise<void> {
    const isIPRangeValid = await this.isIPRangeValid(ip);
    if (!isIPRangeValid) {
      throw new BadRequestException(`Webhook request from unauthorized IP: ${ip}`);
    }

    if (!this.isValidWebhookPayload(payload)) {
      throw new BadRequestException('Invalid webhook payload structure');
    }

    // A refund's `object.id` is the refund, not a payment, so there is no
    // payment to look up under it and no comparable status. The underlying
    // payment is verified in the handler instead.
    if (isRefundNotification(payload)) return;

    const paymentPayload = payload as PaymentWebhookNotification;
    const paymentId = paymentPayload.object.id;
    const webhookStatus = paymentPayload.object.status;

    const { status } = await this.yooKassaProvider.getPayment(paymentId);
    if (status !== webhookStatus) {
      throw new BadRequestException(
        `Payment status mismatch for ${paymentId}: webhook=${webhookStatus}, API=${status}`,
      );
    }
  }

  async isIPRangeValid(ip: string): Promise<boolean> {
    const normalizedIps = this.getNormalizedIPs();
    const matcher = new CIDRMatcher(normalizedIps);
    const ips = ip.split(',').map((i) => i.trim());

    if (!ips.some((i) => matcher.contains(i))) {
      this.logger.warn(`Invalid YooKassa IP: ${ip}`);
      return false;
    }

    return true;
  }

  isValidNotificationEvent(event: string): event is WebhookEvent {
    return [
      'payment.succeeded',
      'payment.canceled',
      'payment.waiting_for_capture',
      'refund.succeeded',
    ].includes(event);
  }

  isValidWebhookPayload(payload: YookassaWebhookNotification): boolean {
    return (
      !!payload.object &&
      payload.type === 'notification' &&
      this.isValidNotificationEvent(payload.event)
    );
  }

  // ── Private helpers ─────────────────────────────────────────────────────

  private async reportPaymentError(
    error: Omit<PaymentErrorEvent, 'event' | 'provider'>,
  ): Promise<void> {
    this.logger.error(
      `YooKassa payment error [${error.kind}] payment=${error.paymentId ?? 'unknown'} user=${error.userId ?? 'unknown'}: ${error.reason}`,
    );
    await this.analyticsClient.track({ event: 'payment_error', provider: 'yookassa', ...error });
  }

  private extractConfirmationUrl(payment: Payments.IPayment): string | undefined {
    const { confirmation } = payment;
    if (confirmation && confirmation.type === 'redirect') {
      return confirmation.confirmation_url;
    }
    return undefined;
  }

  private getNormalizedIPs(): string[] {
    return this.validIpAddresses.map((ipAddr) => {
      if (ipAddr.includes('/')) return ipAddr;
      return ipAddr.includes(':') ? `${ipAddr}/128` : `${ipAddr}/32`;
    });
  }
}

type SubscriptionDetails = Pick<
  SavedPaymentMethod,
  'productName' | 'amount' | 'currency' | 'billingPeriod' | 'renewsAt' | 'status'
>;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What the profile page shows for a subscription, taken from the charge that
 * just settled. Only a subscription charge describes the subscription — an
 * extra-device purchase made with the same method must not overwrite it, so
 * callers pass null details for one.
 */
function subscriptionDetails(
  record: YookassaPayment,
  renewsAt: Date,
  amount: number,
): SubscriptionDetails {
  return {
    productName: 'JungleVPN Подписка',
    amount,
    currency: record.currency,
    billingPeriod: record.selectedPeriod,
    renewsAt,
    status: 'active',
  };
}

function formatRoubles(amount: number, basePrice: number): string {
  return amount === basePrice ? String(basePrice) : amount.toFixed(2);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
