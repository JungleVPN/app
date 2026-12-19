import { BotContext, initialSession } from '@bot/bot.types';
import { MainMenu } from '@bot/navigation/features/main/main.menu';
import { MainMenuService } from '@bot/navigation/features/main/main.service';
import { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { withCopyPromoButton } from '@bot/promo/welcome-promo-line';
import { isValidUsername, withReferral } from '@bot/utils/utils';
import { Injectable } from '@nestjs/common';
import { RemnaService } from '@remna/remna.service';
import { errorReason, redactBotToken } from '@utils/redact';
import { decodeStartPayload } from '@utils/url';
import { isPayFirst, parsePayFirstPercent, withLifecycleClick } from '@workspace/types';
import { Bot, InlineKeyboard } from 'grammy';
import { AnalyticsService } from '../../analytics/analytics.service';

@Injectable()
export class StartCommand {
  constructor(
    readonly mainMenu: MainMenu,
    readonly mainMenuService: MainMenuService,
    readonly remnaService: RemnaService,
    readonly analyticsService: AnalyticsService,
    readonly welcomePromoService: WelcomePromoService,
  ) {}

  register(bot: Bot<BotContext>) {
    bot.chatType('private').command('start', (ctx) => this.handle(ctx));
  }

  async handle(ctx: BotContext): Promise<void> {
    ctx.react('❤').catch((error: unknown) => {
      console.warn('Could not react to /start:', redactBotToken(error));
    });
    if (!ctx.from?.id) return;

    ctx.session.userId = undefined;
    ctx.session.lang = undefined;

    const matchStr = typeof ctx.match === 'string' ? ctx.match : (ctx.match?.[0] ?? '');
    ctx.session.startPayload = decodeStartPayload(matchStr, process.env.REFERRAL_CODE_SECRET ?? '');

    const users = await this.remnaService.getUserByTgId(ctx.from.id);
    const rmnUser = users?.[0] ?? null;

    const adCode =
      ctx.session.startPayload?.type === 'ad' ? ctx.session.startPayload.value : undefined;
    const telegramId = ctx.from.id;

    const tmaAppUrl = process.env.TMA_APP_URL || 'https://app.thejungle.pro';
    ctx.api
      .setChatMenuButton({
        chat_id: ctx.from?.id,
        menu_button: {
          type: 'web_app',
          text: ctx.t('menu-app-button-label'),
          web_app: { url: withReferral(ctx, tmaAppUrl) },
        },
      })
      .catch((error: unknown) => {
        console.warn('Could not set chat menu button:', redactBotToken(error));
        this.analyticsService.trackBotError({
          kind: 'menu_button_failed',
          telegramId,
          adCode,
          reason: errorReason(error),
        });
      });

    if (!rmnUser) {
      const username = isValidUsername(ctx.from?.username)
        ? ctx.from?.username
        : ctx.t('dear-friend');

      const promo = await this.welcomePromoService.promoFor();
      const promoText = this.welcomePromoService.textOf(ctx, promo);
      const welcomeKey = isPayFirst(
        telegramId,
        parsePayFirstPercent(process.env.PUBLIC_PAY_FIRST_PERCENT),
      )
        ? 'setup-prompt-pay-first-text'
        : 'setup-prompt-text';
      const welcomeText = ctx.t(welcomeKey, { username: username! });

      await ctx.reply([welcomeText, promoText].filter(Boolean).join('\n\n'), {
        parse_mode: 'HTML',
        reply_markup: withCopyPromoButton({
          keyboard: new InlineKeyboard().webApp(
            ctx.t('connect-button-label'),
            withLifecycleClick(withReferral(ctx, tmaAppUrl), {
              messageKey: 'welcome',
              channel: 'bot',
            }),
          ),
          promo,
          label: ctx.t('copy-promo-button-label'),
        }),
      });
      this.analyticsService.trackLifecycleMessageSent({
        event: 'lifecycle_message_sent',
        telegramId,
        message_key: 'welcome',
        channel: 'bot',
      });
    } else {
      ctx.session.user = initialSession().user;
      ctx.session.userId = rmnUser.id;

      if (ctx.from.language_code) {
        const existingLang = await this.remnaService.getUserLang(rmnUser.id);
        const resolvedLang = existingLang ?? ctx.from.language_code;
        if (!existingLang) {
          void this.remnaService.upsertUserLang(rmnUser.id, ctx.from.language_code);
        }
        ctx.session.lang = resolvedLang;
      }

      await this.mainMenuService.init(ctx, this.mainMenu, undefined, rmnUser);
    }

    this.analyticsService.trackBotStarted({
      telegramId: ctx.from.id,
      email: rmnUser?.email || null,
      adCode,
      isReturningUser: rmnUser !== null,
    });
  }
}
