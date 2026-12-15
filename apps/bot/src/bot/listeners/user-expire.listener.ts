import * as process from 'node:process';
import { BotService } from '@bot/bot.service';
import { BotContext } from '@bot/bot.types';
import { LocalisationService } from '@bot/localisation/localisation.service';
import { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { withCopyPromoButton, withWelcomePromoLine } from '@bot/promo/welcome-promo-line';
import { safeSendMessage, toDateString } from '@bot/utils/utils';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { WebHookEvent } from '@remna/remna.model';
import { RemnaService } from '@remna/remna.service';
import { UserDto } from '@workspace/types';
import { Bot, InlineKeyboard } from 'grammy';
import { AnalyticsClientService } from '../../analytics/analytics-client.service';

type ExpirationPayload = {
  event: WebHookEvent;
  data: UserDto;
  timestamp: string;
  meta?: { expiration?: number | null } | null;
};

@Injectable()
export class UserExpireListener {
  bot: Bot<BotContext>;

  constructor(
    private readonly botService: BotService,
    private readonly localService: LocalisationService,
    private readonly remnaService: RemnaService,
    private readonly analyticsClient: AnalyticsClientService,
    private readonly welcomePromoService: WelcomePromoService,
  ) {
    this.bot = this.botService.bot;
  }

  @OnEvent('user.expired')
  async listenToUserExpiredEvent(payload: ExpirationPayload) {
    if (payload.data.id != null) {
      await this.analyticsClient.track({
        event: 'subscription_expired',
        userId: payload.data.id,
      });
    }
    await this.handleUserExpireEvent(payload);
  }

  @OnEvent('user.expiration')
  async listenToUserExpirationEvent(payload: ExpirationPayload) {
    await this.handleUserExpireEvent(payload);
  }

  async handleUserExpireEvent(payload: ExpirationPayload) {
    const telegramId = payload.data.telegramId;

    const locale =
      (payload.data.id != null ? await this.remnaService.getUserLang(payload.data.id) : null) ||
      process.env.DEFAULT_LOCALE ||
      'ru';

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

    const formattedDate = toDateString(payload.data.expireAt);
    const translationKey = this.getTranslationKey(payload.event, payload.meta?.expiration ?? null);

    const promo =
      payload.event === 'user.expiration' && payload.data.id != null
        ? await this.welcomePromoService.promoFor({ userId: payload.data.id })
        : null;

    const text = withWelcomePromoLine({
      text: this.localService.i18n.t(locale, translationKey, { formattedDate }),
      promo,
      translate: (key, vars) => this.localService.i18n.t(locale, key, vars),
    });

    if (telegramId) {
      await safeSendMessage(this.bot, telegramId, text, {
        parse_mode: 'HTML',
        reply_markup: withCopyPromoButton({
          keyboard,
          promo,
          label: this.localService.i18n.t(locale, 'copy-promo-button-label'),
        }),
      });
    }
  }

  getTranslationKey(event: WebHookEvent, expirationHours: number | null): string {
    if (event === 'user.expired') {
      return 'expired-subscription-text';
    }

    if (event === 'user.expiration') {
      if (expirationHours === null) return 'expired-subscription-text';
      if (expirationHours >= 48) return 'expired-48-hours-ago-subscription-text';
      if (expirationHours > 0) return 'expired-24-hours-ago-subscription-text';
      if (expirationHours >= -24) return 'expires-in-24-hours-subscription-text';
      return 'expires-in-48-hours-subscription-text';
    }

    return 'expired-subscription-text';
  }
}
