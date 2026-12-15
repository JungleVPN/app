import * as process from 'node:process';
import { BotService } from '@bot/bot.service';
import { BotContext } from '@bot/bot.types';
import { LocalisationService } from '@bot/localisation/localisation.service';
import { WelcomePromo, WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { withCopyPromoButton, withWelcomePromoLine } from '@bot/promo/welcome-promo-line';
import { safeSendMessage, toDateString } from '@bot/utils/utils';
import { Injectable, Logger } from '@nestjs/common';
import { PaymentsService } from '@payments/payments.service';
import type { LifecycleMessageKey } from '@workspace/types';
import { Bot, InlineKeyboard } from 'grammy';
import { AnalyticsClientService } from '../../analytics/analytics-client.service';

/** Who a lifecycle message speaks to: a trial user is pitched, a payer is reminded to renew. */
export type LifecycleAudience = 'trial' | 'payer';

export type LifecycleMessage = {
  userId: number | null;
  telegramId: number;
  locale: string;
  messageKey: LifecycleMessageKey;
  textKey: string;
  deadline: string | Date;
  offerPromo: boolean;
  showPromoEnd?: boolean;
};

const DEFAULT_PAYMENT_URL = 'https://app.thejungle.pro/profile/payments';

/**
 * Sends the messages that walk a user from trial to payment: each one names the deadline,
 * carries a Pay button and, for trial users, the welcome promo with a button that copies it.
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
      promo: message.showPromoEnd ? promo : null,
      translate: t,
    });

    const keyboard = InlineKeyboard.from([
      [
        {
          text: t('pay-button-label'),
          web_app: { url: process.env.TMA_APP_PAYMENT_URL || DEFAULT_PAYMENT_URL },
          style: 'success',
        },
      ],
    ]);

    const sent = await safeSendMessage(this.bot, message.telegramId, text, {
      parse_mode: 'HTML',
      reply_markup: withCopyPromoButton({ keyboard, promo, label: t('copy-promo-button-label') }),
    });
    if (typeof sent !== 'object' || sent === null) return;

    await this.analyticsClient.track({
      event: 'lifecycle_message_sent',
      ...(message.userId != null ? { userId: message.userId } : { telegramId: message.telegramId }),
      message_key: message.messageKey,
      channel: 'bot',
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
