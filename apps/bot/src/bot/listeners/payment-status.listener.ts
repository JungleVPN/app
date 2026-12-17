import * as process from 'node:process';
import { BotService } from '@bot/bot.service';
import { BotContext } from '@bot/bot.types';
import { LifecycleMessage, LifecycleMessenger } from '@bot/lifecycle/lifecycle-messenger';
import { LocalisationService } from '@bot/localisation/localisation.service';
import { safeSendMessage, toDateString } from '@bot/utils/utils';
import { LocaleId } from '@grammyjs/i18n';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { RemnaService } from '@remna/remna.service';
import { Payments } from '@shared/payments';
import { UserDto } from '@workspace/types';
import { Bot, InlineKeyboard } from 'grammy';

/**
 * Mapping from YooKassa `CancelReason` to the localisation key we show the
 * user. Reasons are grouped by what action the user is expected to take so
 * we don't end up with 20 near-identical translation strings.
 */
const CANCEL_REASON_I18N_KEY: Record<Payments.CancelReason, string> = {
  insufficient_funds: 'payment-failed-insufficient-funds-text',
  card_expired: 'payment-failed-card-expired-text',
  invalid_card_number: 'payment-failed-invalid-card-text',
  invalid_csc: 'payment-failed-invalid-card-text',
  '3d_secure_failed': 'payment-failed-3ds-text',
  fraud_suspected: 'payment-failed-fraud-text',
  call_issuer: 'payment-failed-issuer-text',
  issuer_unavailable: 'payment-failed-issuer-text',
  payment_method_restricted: 'payment-failed-issuer-text',
  payment_method_limit_exceeded: 'payment-failed-limit-text',
  country_forbidden: 'payment-failed-country-text',
  unsupported_mobile_operator: 'payment-failed-country-text',
  identification_required: 'payment-failed-identification-text',
  expired_on_capture: 'payment-failed-expired-text',
  expired_on_confirmation: 'payment-failed-expired-text',
  deal_expired: 'payment-failed-expired-text',
  internal_timeout: 'payment-failed-timeout-text',
  permission_revoked: 'payment-failed-permission-revoked-text',
  canceled_by_merchant: 'payment-failed-text',
  general_decline: 'payment-failed-general-decline-text',
  no_active_method: 'no-active-method-text',
};

/** Generic fallback used for unknown / missing reasons. */
const DEFAULT_FAILURE_I18N_KEY = 'payment-failed-text';

type DayBeforeMessage = Pick<
  LifecycleMessage,
  'messageKey' | 'textKey' | 'emailSubjectKey' | 'primaryAction'
>;

const RENEWAL_BY_HAND: DayBeforeMessage = {
  messageKey: 'renewal_24h',
  textKey: 'no-active-method-text',
};

/** Only an explicit null counts: a payload without traffic data keeps the pay pitch. */
const trialEndsTomorrow = (user: UserDto): DayBeforeMessage =>
  user.userTraffic?.firstConnectedAt === null
    ? {
        messageKey: 'trial_ends_24h_not_connected',
        textKey: 'trial-ends-24h-connect-first-text',
        emailSubjectKey: 'trial-ends-24h-connect-first-email-subject',
        primaryAction: 'connect',
      }
    : {
        messageKey: 'trial_ends_24h',
        textKey: 'trial-ends-24h-text',
        emailSubjectKey: 'trial-ends-24h-email-subject',
      };

/**
 * Handles payment notifications from the backend.
 * All business logic (subscription updates, referral rewards) is handled by the backend.
 * This listener only sends Telegram messages to the user.
 */
@Injectable()
export class PaymentStatusListener {
  bot: Bot<BotContext>;
  logger = new Logger(PaymentStatusListener.name);

  constructor(
    private readonly botService: BotService,
    private readonly localService: LocalisationService,
    private readonly remnaService: RemnaService,
    private readonly messenger: LifecycleMessenger,
  ) {
    this.bot = this.botService.bot;
  }

  private async resolveLocale(user: UserDto): Promise<string> {
    const lang = user.id != null ? await this.remnaService.getUserLang(user.id) : null;
    return lang || (process.env.DEFAULT_LOCALE as LocaleId);
  }

  @OnEvent('notify.payment.succeeded')
  async handlePaymentSucceeded(body: {
    payload: Payments.PaymentSucceededEventPayload | Payments.PaymentFailedEventPayload;
    user: UserDto;
  }) {
    const { user, payload } = body;
    const locale = await this.resolveLocale(user);

    if (!user.telegramId) return;

    if (payload.purpose === 'extra_device') {
      await this.sendExtraDeviceSuccessMessage(user.telegramId, locale);
    } else if (payload.provider === 'stripe') {
      await this.sendStripeSuccessMessage({
        telegramId: user.telegramId,
        invoiceUrl: payload.invoiceUrl,
        subscriptionUrl: user.subscriptionUrl,
        expireAt: user.expireAt,
        locale,
      });
    } else {
      await this.sendYookassaSuccessMessage(user, locale);
    }
  }

  /**
   * Payments' autopayment run, a day before access ends, found no saved method to charge
   * (Remnawave's -24 h expiry webhook reaches the bot only this way). A payer is asked to
   * renew by hand. A trial user hears the trial ends tomorrow: with a Pay button once a
   * device has connected, and before that with a Connect button, since paying for a VPN
   * that never worked does not convert.
   */
  @OnEvent('notify.payment.no_active_method')
  async handleNoActiveMethod(body: {
    payload: Payments.PaymentFailedEventPayload;
    user: UserDto;
  }): Promise<void> {
    const { user } = body;

    const audience = await this.messenger.audienceOf(user.id ?? null);
    await this.messenger.send({
      ...(audience === 'trial' ? trialEndsTomorrow(user) : RENEWAL_BY_HAND),
      userId: user.id ?? null,
      telegramId: user.telegramId || null,
      email: user.email ?? null,
      locale: await this.resolveLocale(user),
      deadline: user.expireAt,
      offerPromo: audience === 'trial',
    });
  }

  @OnEvent('notify.payment.canceled')
  handlePaymentCanceled(body: {
    payload: Payments.PaymentFailedEventPayload;
    user: UserDto;
  }): Promise<void> {
    return this.commonPaymentFailed(body);
  }

  @OnEvent('notify.payment.autopayment_failed')
  handleAutopaymentFailed(body: {
    payload: Payments.PaymentFailedEventPayload;
    user: UserDto;
  }): Promise<void> {
    return this.commonPaymentFailed(body);
  }

  @OnEvent('notify.payment.autopayment_exhausted')
  handleAutopaymentExhausted(body: {
    payload: Payments.PaymentFailedEventPayload;
    user: UserDto;
  }): Promise<void> {
    return this.commonPaymentFailed(body);
  }

  @OnEvent('notify.payment.insufficient_funds')
  handleInsufficientFunds(body: {
    payload: Payments.PaymentFailedEventPayload;
    user: UserDto;
  }): Promise<void> {
    return this.commonPaymentFailed(body);
  }

  @OnEvent('notify.payment.general_decline')
  handleGeneralDecline(body: {
    payload: Payments.PaymentFailedEventPayload;
    user: UserDto;
  }): Promise<void> {
    return this.commonPaymentFailed(body);
  }

  async commonPaymentFailed(body: {
    payload: Payments.PaymentFailedEventPayload;
    user: UserDto;
  }): Promise<void> {
    const { payload, user } = body;
    const locale = await this.resolveLocale(user);
    const i18n = this.localService.i18n;

    const i18nKey = this.resolveFailureI18nKey(payload.reason);

    const text = i18n.t(locale, i18nKey);

    const keyboard = InlineKeyboard.from([
      [
        {
          text: this.localService.i18n.t(locale, 'pay-button-label'),
          web_app: {
            url: process.env.TMA_APP_PAYMENT_URL || 'https://app.thejungle.pro/profile/payments',
          },
          style: 'success',
        },
      ],
    ]);

    if (user.telegramId) {
      await safeSendMessage(this.bot, user.telegramId, text, {
        reply_markup: keyboard,
        parse_mode: 'HTML',
      });
    }
  }

  /**
   * Resolves the localisation key for a given cancellation reason, falling back
   * to the generic failure message for unknown or missing values.
   */
  private resolveFailureI18nKey(reason?: Payments.CancelReason | string): string {
    if (!reason) return DEFAULT_FAILURE_I18N_KEY;
    return CANCEL_REASON_I18N_KEY[reason as Payments.CancelReason] ?? DEFAULT_FAILURE_I18N_KEY;
  }

  private async sendExtraDeviceSuccessMessage(telegramId: number, locale: string) {
    const i18n = this.localService.i18n;

    const menu = new InlineKeyboard()
      .webApp(
        i18n.t(locale, 'profile-button-label'),
        process.env.TMA_APP_URL || 'https://app.thejungle.pro',
      )
      .row()
      .text(i18n.t(locale, 'home-button-label'), 'navigate_main');

    await safeSendMessage(this.bot, telegramId, i18n.t(locale, 'extra-device-success-text'), {
      reply_markup: menu,
    });
  }

  private async sendYookassaSuccessMessage(user: UserDto, locale: string) {
    const i18n = this.localService.i18n;

    if (!user.telegramId) return;

    const successMenu = new InlineKeyboard()
      .webApp(
        i18n.t(locale, 'profile-button-label'),
        process.env.TMA_APP_URL || 'https://app.thejungle.pro',
      )
      .row()
      .text(i18n.t(locale, 'home-button-label'), 'navigate_main');

    await safeSendMessage(
      this.bot,
      user.telegramId,
      i18n.t(locale, 'payment-success-text', { expireAt: toDateString(user.expireAt) }),
      {
        reply_markup: successMenu,
      },
    );
  }

  private async sendStripeSuccessMessage({
    telegramId,
    locale,
    expireAt,
    invoiceUrl,
    subscriptionUrl,
  }: {
    telegramId: number;
    locale: string;
    expireAt: Date;
    invoiceUrl?: string;
    subscriptionUrl?: string;
  }) {
    const i18n = this.localService.i18n;
    const formattedDate = toDateString(expireAt);

    const text = i18n.t(locale, 'invoice-payment-success-text', {
      expireAt: formattedDate,
    });

    const successMenu = new InlineKeyboard()
      .webApp(
        this.localService.i18n.t(locale, 'profile-button-label'),
        process.env.TMA_APP_PAYMENT_URL || 'https://app.thejungle.pro/profile/payments',
      )
      .url(i18n.t(locale, 'invoice-button-label'), invoiceUrl || subscriptionUrl || '#')
      .row()
      .text(i18n.t(locale, 'home-button-label'), 'navigate_main');

    await safeSendMessage(this.bot, telegramId, text, {
      reply_markup: successMenu,
      parse_mode: 'HTML',
    });
  }
}
