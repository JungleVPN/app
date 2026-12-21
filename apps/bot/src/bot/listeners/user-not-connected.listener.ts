import * as process from 'node:process';
import { BotService } from '@bot/bot.service';
import { BotContext } from '@bot/bot.types';
import { neverHadTrial } from '@bot/lifecycle/never-had-trial';
import { LocalisationService } from '@bot/localisation/localisation.service';
import {
  buildNotConnectedEmailHtml,
  buildNotConnectedEmailSubject,
  NotConnectedEmailLocale,
  NotConnectedEmailStage,
  toNotConnectedEmailLocale,
} from '@bot/notifications/user-not-connected-email-templates';
import { ZohoEmailService } from '@bot/notifications/zoho-email.service';
import { WelcomePromo, WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { withCopyPromoButton, withWelcomePromoLine } from '@bot/promo/welcome-promo-line';
import { safeSendMessage } from '@bot/utils/utils';
import { LocaleId } from '@grammyjs/i18n';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { WebHookEvent } from '@remna/remna.model';
import { RemnaService } from '@remna/remna.service';
import {
  type LifecycleMessageChannel,
  type LifecycleMessageKey,
  scopeHost,
  UserDto,
  type UserScope,
  withLifecycleClick,
} from '@workspace/types';
import { Bot, InlineKeyboard } from 'grammy';
import { AnalyticsClientService } from '../../analytics/analytics-client.service';

const SECOND_STAGE_HOURS = 24;

const messageKeyFor = (stage: NotConnectedEmailStage): LifecycleMessageKey =>
  stage === 24 ? 'not_connected_24h' : 'not_connected_1h';
const DEFAULT_SUPPORT_URL = 'https://t.me/JungleVPN_support_bot';
const DEFAULT_EMAIL_LOCALE: NotConnectedEmailLocale = 'en';

type NotConnectedPayload = {
  event: WebHookEvent;
  data: UserDto;
  timestamp: string;
  meta?: { expiration?: number | null } | null;
};

/**
 * Helps a user whose device has not connected yet to set it up, by bot and email, at the
 * hours the panel's NOT_CONNECTED_USERS_NOTIFICATIONS_AFTER_HOURS names ([1, 24]): no price,
 * just Connect and Support. Anything under a day is the first nudge; a day or more is the
 * second, so a 48 h webhook left over from the old setting still gets the second nudge.
 * An account created already expired (pay-first) has nothing to set up until it pays, so it
 * gets no nudge.
 */
@Injectable()
export class UserNotConnectedListener {
  bot: Bot<BotContext>;
  private readonly logger = new Logger(UserNotConnectedListener.name);

  constructor(
    readonly botService: BotService,
    readonly localService: LocalisationService,
    readonly remnaService: RemnaService,
    readonly zohoEmailService: ZohoEmailService,
    readonly welcomePromoService: WelcomePromoService,
    readonly analyticsClient: AnalyticsClientService,
  ) {
    this.bot = this.botService.bot;
  }

  @OnEvent('user.not_connected')
  async listenToUserNotConnectedEvent(payload: NotConnectedPayload) {
    if (neverHadTrial(payload.data)) return;
    const locale =
      (payload.data.id != null ? await this.remnaService.getUserLang(payload.data.id) : null) ||
      (process.env.DEFAULT_LOCALE as LocaleId);
    const stage = this.resolveStage(payload.meta?.expiration ?? null);
    const promo = await this.welcomePromoService.promoFor(
      payload.data.id != null ? { userId: payload.data.id } : {},
    );

    const keyboard = InlineKeyboard.from([
      [
        {
          text: this.localService.i18n.t(locale, 'connect-button-label'),
          web_app: {
            url: withLifecycleClick(process.env.TMA_APP_URL || 'https://app.thejungle.pro', {
              messageKey: messageKeyFor(stage),
              channel: 'bot',
            }),
          },
          style: 'success',
        },
      ],
      [
        {
          text: this.localService.i18n.t(locale, 'support-button-label'),
          url: process.env.SUPPORT_TG_URL || DEFAULT_SUPPORT_URL,
        },
      ],
    ]);

    if (payload.data.telegramId) {
      const sent = await this.sendSetupHelp({
        telegramId: payload.data.telegramId,
        locale,
        stage,
        keyboard,
        promo,
      });
      if (typeof sent === 'object' && sent !== null) {
        await this.trackSend(payload.data, stage, 'bot');
      }
    } else {
      this.logger.warn('Skipping not-connected bot message: telegramId is null');
    }

    await this.sendNotConnectedEmail(payload.data, locale, stage, promo);
  }

  private async trackSend(
    user: UserDto,
    stage: NotConnectedEmailStage,
    channel: LifecycleMessageChannel,
  ): Promise<void> {
    const recipient =
      user.id != null
        ? { userId: user.id }
        : user.telegramId
          ? { telegramId: user.telegramId }
          : null;
    if (!recipient) return;

    await this.analyticsClient.track({
      event: 'lifecycle_message_sent',
      ...recipient,
      message_key: messageKeyFor(stage),
      channel,
    });
  }

  private resolveStage(expirationHours: number | null): NotConnectedEmailStage {
    return expirationHours !== null && expirationHours >= SECOND_STAGE_HOURS ? 24 : 1;
  }

  /**
   * Which site to link to: the storefront the user belongs to, from the scope stored
   * on them — the durable record of where they signed up. Not their squads, which say
   * which nodes they may reach and rerouted a paying RU customer to the global
   * storefront the moment they were given an admin or extra access squad. Not
   * `metadata.lang` either, which is a display preference they can change, nor
   * PUBLIC_WEB_APP_URL/TMA_APP_URL, which don't identify a storefront at all.
   *
   * A scope that could not be read falls back to global: a link has to point
   * somewhere, and the global storefront can serve any user.
   */
  private siteUrlFor(scope: UserScope | null): string {
    const host = scopeHost(scope ?? 'global', {
      ru: process.env.PUBLIC_DOMAIN_RU,
      global: process.env.PUBLIC_DOMAIN_GLOBAL,
    });

    return host ? `https://${host}` : process.env.PUBLIC_WEB_APP_URL || 'https://thejungle.pro';
  }

  private withPromoLine(text: string, locale: LocaleId, promo: WelcomePromo | null): string {
    return withWelcomePromoLine({
      text,
      promo,
      translate: (key, vars) => this.localService.i18n.t(locale, key, vars),
    });
  }

  private withCopyButton(
    keyboard: InlineKeyboard,
    locale: LocaleId,
    promo: WelcomePromo | null,
  ): InlineKeyboard {
    return withCopyPromoButton({
      keyboard,
      promo,
      label: this.localService.i18n.t(locale, 'copy-promo-button-label'),
    });
  }

  private sendSetupHelp({
    telegramId,
    locale,
    stage,
    keyboard,
    promo,
  }: {
    telegramId: number;
    locale: LocaleId;
    stage: NotConnectedEmailStage;
    keyboard: InlineKeyboard;
    promo: WelcomePromo | null;
  }) {
    const text = this.withPromoLine(
      this.localService.i18n.t(locale, `user-not-connected-${stage}h`),
      locale,
      promo,
    );

    return safeSendMessage(this.bot, telegramId, text, {
      parse_mode: 'HTML',
      reply_markup: this.withCopyButton(keyboard, locale, promo),
    });
  }

  async sendNotConnectedEmail(
    user: UserDto,
    locale: LocaleId,
    stage: NotConnectedEmailStage,
    promo: WelcomePromo | null = null,
  ): Promise<void> {
    if (!this.zohoEmailService.hasCredentials) {
      this.logger.warn('Zoho credentials not configured, skipping not-connected email');
      return;
    }

    const email = user.email;
    if (!email) {
      this.logger.log(`Skipping not-connected email: no email address for userId=${user.id}`);
      return;
    }

    const emailLocale: NotConnectedEmailLocale =
      toNotConnectedEmailLocale(locale) ?? DEFAULT_EMAIL_LOCALE;
    const subject = buildNotConnectedEmailSubject(emailLocale, stage);
    const html = buildNotConnectedEmailHtml({
      locale: emailLocale,
      stage,
      appUrl: withLifecycleClick(this.siteUrlFor(await this.remnaService.getUserScope(user.id)), {
        messageKey: messageKeyFor(stage),
        channel: 'email',
      }),
      promo,
      supportUrl: `mailto:${process.env.SUPPORT_EMAIL}` || 'support@jungle-vpn.com',
    });

    try {
      await this.zohoEmailService.sendEmail(email, subject, html);
      await this.trackSend(user, stage, 'email');
      this.logger.log(`Not-connected email (${stage}h) sent to userId=${user.id} email=${email}`);
    } catch (err: unknown) {
      const detail = this.zohoEmailService.describeError(err);
      this.logger.error(
        `Failed to send not-connected email (${stage}h) to userId=${user.id} email=${email}: ${detail}`,
      );
    }
  }
}
