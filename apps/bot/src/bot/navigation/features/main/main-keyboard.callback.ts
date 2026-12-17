import * as process from 'node:process';
import { BotContext } from '@bot/bot.types';
import { ReferralMenu } from '@bot/navigation/features/referral/referral.menu';
import { ReferralMenuService } from '@bot/navigation/features/referral/referral.service';
import { SupportMenu } from '@bot/navigation/features/support/support.menu';
import { Base } from '@bot/navigation/menu.base';
import { hears } from '@grammyjs/i18n';
import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { Bot, InlineKeyboard } from 'grammy';
import { buildConnectUrl, buildPaymentUrl } from './main.urls';

@Injectable()
export class MainKeyboardCallback extends Base {
  constructor(
    @Inject(forwardRef(() => ReferralMenu))
    readonly referralMenu: ReferralMenu,
    readonly referralMenuService: ReferralMenuService,
    readonly supportMenu: SupportMenu,
  ) {
    super();
  }

  register(bot: Bot<BotContext>) {
    // Connect and Pay now open the Mini App straight from the main keyboard
    // (see MainMenu). These text handlers stay for users whose chat still
    // shows the old plain-text keyboard.
    bot.filter(hears('connect-button-label'), async (ctx) => {
      await ctx.reply(ctx.t('connect-instruction-text'), {
        reply_markup: new InlineKeyboard()
          .webApp(ctx.t('connect-button-label'), buildConnectUrl(ctx))
          .success(),
      });
    });

    bot.filter(hears('pay-button-label'), async (ctx) => {
      await ctx.reply(ctx.t('pay-instruction-text'), {
        reply_markup: new InlineKeyboard()
          .webApp(ctx.t('pay-button-label'), buildPaymentUrl(ctx))
          .success(),
      });
    });

    bot.filter(hears('referra-button-label'), async (ctx) => {
      await this.referralMenuService.init(ctx, this.referralMenu.menu);
    });

    bot.filter(hears('chanel-button-label'), async (ctx) => {
      await ctx.reply(ctx.t('chanel-instruction-text'), {
        reply_markup: new InlineKeyboard().url(
          ctx.t('chanel-button-label'),
          process.env.TELEGRAM_CHANNEL_URL || 'https://t.me/in_the_jungle',
        ),
      });
    });

    bot.filter(hears('not-workinig-button-label'), async (ctx) => {
      await this.render(ctx, ctx.t('support-text'), this.supportMenu.menu);
    });
  }
}
