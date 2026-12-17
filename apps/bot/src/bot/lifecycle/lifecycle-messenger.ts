import * as process from 'node:process';
import { BotService } from '@bot/bot.service';
import { BotContext } from '@bot/bot.types';
import { LocalisationService } from '@bot/localisation/localisation.service';
import {
  renderEmailHtml,
  toNotConnectedEmailLocale,
} from '@bot/notifications/user-not-connected-email-templates';
import { ZohoEmailService } from '@bot/notifications/zoho-email.service';
import { WelcomePromo, WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { withCopyPromoButton, withWelcomePromoLine } from '@bot/promo/welcome-promo-line';
import { safeSendMessage, toDateString } from '@bot/utils/utils';
import { Injectable, Logger } from '@nestjs/common';
import { PaymentsService } from '@payments/payments.service';
import { RemnaService } from '@remna/remna.service';
import {
  type LifecycleMessageKey,
  scopeHost,
  type UserScope,
  withLifecycleClick,
} from '@workspace/types';
import { Bot, InlineKeyboard } from 'grammy';
import { AnalyticsClientService } from '../../analytics/analytics-client.service';

/** Who a lifecycle message speaks to: a trial user is pitched, a payer is reminded to renew. */
export type LifecycleAudience = 'trial' | 'payer';

/** What the message's one button asks for: paying, or, before any device has connected, connecting. */
export type LifecycleAction = 'pay' | 'connect';

export type LifecycleMessage = {
  userId: number | null;
  telegramId: number | null;
  email?: string | null;
  locale: string;
  messageKey: LifecycleMessageKey;
  textKey: string;
  /** Set on the messages that also go out by email: the key of the email's subject. */
  emailSubjectKey?: string;
  deadline: string | Date;
  offerPromo: boolean;
  /** Pay when left out. */
  primaryAction?: LifecycleAction;
};

const DEFAULT_PAYMENT_URL = 'https://app.thejungle.pro/profile/payments';
const DEFAULT_APP_URL = 'https://app.thejungle.pro';
const SITE_PATH: Record<LifecycleAction, string> = {
  pay: '/profile/subscription',
  connect: '',
};
const BUTTON_LABEL_KEY: Record<LifecycleAction, string> = {
  pay: 'pay-button-label',
  connect: 'connect-button-label',
};

/** The storefront the user signed up on; global when their scope cannot be read. */
const siteUrlFor = (scope: UserScope | null, action: LifecycleAction): string => {
  const host = scopeHost(scope ?? 'global', {
    ru: process.env.PUBLIC_DOMAIN_RU,
    global: process.env.PUBLIC_DOMAIN_GLOBAL,
  });
  return `${host ? `https://${host}` : process.env.PUBLIC_WEB_APP_URL || 'https://thejungle.pro'}${SITE_PATH[action]}`;
};

const telegramAppUrlFor = (action: LifecycleAction): string =>
  action === 'connect'
    ? process.env.TMA_APP_URL || DEFAULT_APP_URL
    : process.env.TMA_APP_PAYMENT_URL || DEFAULT_PAYMENT_URL;

/**
 * Sends the messages that walk a user from trial to payment: each one names the deadline,
 * carries one button (Pay, or Connect for a trial user whose device never connected) and,
 * for trial users, the welcome promo with a button that copies it and the date it stops working.
 * A message counts as sent, and is tracked as `lifecycle_message_sent`, only once Telegram
 * has accepted it.
 */
@Injectable()
export class LifecycleMessenger {
  private readonly bot: Bot<BotContext>;
  private readonly logger = new Logger(LifecycleMessenger.name);

  constructor(
    botService: BotService,
    private readonly localService: LocalisationService,
    private readonly paymentsService: PaymentsService,
    private readonly welcomePromoService: WelcomePromoService,
    private readonly analyticsClient: AnalyticsClientService,
    private readonly zohoEmailService: ZohoEmailService,
    private readonly remnaService: RemnaService,
  ) {
    this.bot = botService.bot;
  }

  /**
   * A user with a settled subscription payment, one whose history cannot be read and one
   * without a Remnawave id are all treated as payers, rather than risk pitching a customer.
   */
  async audienceOf(userId: number | null): Promise<LifecycleAudience> {
    if (userId == null) return 'payer';
    try {
      return (await this.paymentsService.hasEverPaid(userId)) ? 'payer' : 'trial';
    } catch (error) {
      this.logger.warn(
        `Treating userId=${userId} as a payer: ${error instanceof Error ? error.message : error}`,
      );
      return 'payer';
    }
  }

  async send(message: LifecycleMessage): Promise<void> {
    const t = (key: string, vars?: Record<string, string | number>) =>
      this.localService.i18n.t(message.locale, key, vars);

    const promo =
      message.offerPromo && message.userId != null
        ? await this.welcomePromoService.promoFor({ userId: message.userId })
        : null;

    const text = withPromoEndLine({
      text: withWelcomePromoLine({
        text: t(message.textKey, { formattedDate: toDateString(message.deadline) }),
        promo,
        translate: t,
      }),
      promo,
      translate: t,
    });

    await this.sendToTelegram({ message, text, promo, label: t('copy-promo-button-label') });
    if (message.email && message.emailSubjectKey) {
      await this.sendEmail({
        message,
        to: message.email,
        subject: t(message.emailSubjectKey),
        text,
        ctaLabel: t(BUTTON_LABEL_KEY[message.primaryAction ?? 'pay']),
      });
    }
  }

  private async sendToTelegram({
    message,
    text,
    promo,
    label,
  }: {
    message: LifecycleMessage;
    text: string;
    promo: WelcomePromo | null;
    label: string;
  }): Promise<void> {
    if (message.telegramId == null) return;
    const action = message.primaryAction ?? 'pay';
    const keyboard = InlineKeyboard.from([
      [
        {
          text: this.localService.i18n.t(message.locale, BUTTON_LABEL_KEY[action]),
          web_app: {
            url: withLifecycleClick(telegramAppUrlFor(action), {
              messageKey: message.messageKey,
              channel: 'bot',
            }),
          },
          style: 'success',
        },
      ],
    ]);

    const sent = await safeSendMessage(this.bot, message.telegramId, text, {
      parse_mode: 'HTML',
      reply_markup: withCopyPromoButton({ keyboard, promo, label }),
    });
    if (typeof sent !== 'object' || sent === null) return;

    await this.analyticsClient.track({
      event: 'lifecycle_message_sent',
      ...(message.userId != null ? { userId: message.userId } : { telegramId: message.telegramId }),
      message_key: message.messageKey,
      channel: 'bot',
    });
  }

  private async sendEmail({
    message,
    to,
    subject,
    text,
    ctaLabel,
  }: {
    message: LifecycleMessage;
    to: string;
    subject: string;
    text: string;
    ctaLabel: string;
  }): Promise<void> {
    if (!this.zohoEmailService.hasCredentials || message.userId == null) return;

    const html = renderEmailHtml({
      locale: toNotConnectedEmailLocale(message.locale) ?? 'en',
      headline: subject,
      bodyCopy: text.replaceAll('\n', '<br>'),
      ctaLabel,
      ctaUrl: withLifecycleClick(
        siteUrlFor(
          await this.remnaService.getUserScope(message.userId),
          message.primaryAction ?? 'pay',
        ),
        { messageKey: message.messageKey, channel: 'email' },
      ),
      supportUrl: `mailto:${process.env.SUPPORT_EMAIL}`,
    });

    try {
      await this.zohoEmailService.sendEmail(to, subject, html);
    } catch (err: unknown) {
      this.logger.error(
        `Failed to email ${message.messageKey} to userId=${message.userId}: ${this.zohoEmailService.describeError(err)}`,
      );
      return;
    }

    await this.analyticsClient.track({
      event: 'lifecycle_message_sent',
      userId: message.userId,
      message_key: message.messageKey,
      channel: 'email',
    });
  }
}

const withPromoEndLine = ({
  text,
  promo,
  translate,
}: {
  text: string;
  promo: WelcomePromo | null;
  translate: (key: string, vars?: Record<string, string | number>) => string;
}): string =>
  promo?.endsAt
    ? `${text}\n\n${translate('promo-ends-line', { endsAt: toDateString(promo.endsAt) })}`
    : text;
