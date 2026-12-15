import * as process from 'node:process';
import { BotService } from '@bot/bot.service';
import { BotContext } from '@bot/bot.types';
import { LocalisationService } from '@bot/localisation/localisation.service';
import { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { withCopyPromoButton, withWelcomePromoLine } from '@bot/promo/welcome-promo-line';
import { safeSendMessage, toDateString } from '@bot/utils/utils';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PaymentsService } from '@payments/payments.service';
import { WebHookEvent } from '@remna/remna.model';
import { UserDto } from '@workspace/types';
import { Bot, InlineKeyboard } from 'grammy';
import { AnalyticsClientService } from '../../analytics/analytics-client.service';

type UserFirstConnectedPayload = {
  event: WebHookEvent;
  data: UserDto;
  timestamp: string;
};

type FirstConnectedUser = UserDto & { telegramId: number };

/** Telegram users all belong to the RU storefront, so they are written to in Russian. */
const LOCALE = 'ru';

@Injectable()
export class UserFirstConnectedListener {
  private readonly bot: Bot<BotContext>;
  private readonly logger = new Logger(UserFirstConnectedListener.name);

  constructor(
    botService: BotService,
    private readonly localService: LocalisationService,
    private readonly paymentsService: PaymentsService,
    private readonly welcomePromoService: WelcomePromoService,
    private readonly analyticsClient: AnalyticsClientService,
  ) {
    this.bot = botService.bot;
  }

  @OnEvent('user.first_connected')
  async listenToUserFirstConnectedEvent(payload: UserFirstConnectedPayload) {
    const user = payload.data;
    if (user.id == null) return;

    await this.analyticsClient.track({ event: 'user_first_connected', userId: user.id });

    if (!user.telegramId) return;
    if (!(await this.isTrialUser(user.id))) return;

    await this.sendFirstConnectMessage({ ...user, telegramId: user.telegramId });
  }

  /**
   * The message is a nudge to buy, so anyone with a settled subscription payment is left
   * alone; when the payment history cannot be read the user is treated as a payer rather
   * than risk pitching a customer.
   */
  private async isTrialUser(userId: number): Promise<boolean> {
    try {
      return !(await this.paymentsService.hasEverPaid(userId));
    } catch (error) {
      this.logger.warn(
        `Skipping first-connect message for userId=${userId}: ${error instanceof Error ? error.message : error}`,
      );
      return false;
    }
  }

  private async sendFirstConnectMessage(user: FirstConnectedUser): Promise<void> {
    const t = (key: string, vars?: Record<string, string | number>) =>
      this.localService.i18n.t(LOCALE, key, vars);

    const promo = await this.welcomePromoService.promoFor({ userId: user.id });
    const text = withWelcomePromoLine({
      text: t('first-connect-text', { formattedDate: toDateString(user.expireAt) }),
      promo,
      translate: t,
    });

    const keyboard = InlineKeyboard.from([
      [
        {
          text: t('pay-button-label'),
          web_app: {
            url: process.env.TMA_APP_PAYMENT_URL || 'https://app.thejungle.pro/profile/payments',
          },
          style: 'success',
        },
      ],
    ]);

    const sent = await safeSendMessage(this.bot, user.telegramId, text, {
      parse_mode: 'HTML',
      reply_markup: withCopyPromoButton({ keyboard, promo, label: t('copy-promo-button-label') }),
    });
    if (typeof sent === 'string') return;

    await this.analyticsClient.track({
      event: 'lifecycle_message_sent',
      userId: user.id,
      message_key: 'first_connect',
      channel: 'bot',
    });
  }
}
