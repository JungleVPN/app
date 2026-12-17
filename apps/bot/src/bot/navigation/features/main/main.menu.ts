import { BotContext } from '@bot/bot.types';
import { Injectable } from '@nestjs/common';
import { Keyboard } from 'grammy';
import { buildConnectUrl, buildPaymentUrl } from './main.urls';

@Injectable()
export class MainMenu {
  build(ctx: BotContext): Keyboard {
    return new Keyboard()
      .webApp(ctx.t('connect-button-label'), buildConnectUrl(ctx)).success()
      .webApp(ctx.t('pay-button-label'), buildPaymentUrl(ctx)).primary()
      .row()
      .text(ctx.t('referra-button-label'))
      .text(ctx.t('chanel-button-label'))
      .row()
      .text(ctx.t('not-workinig-button-label'))
      .resized()
      .persistent();
  }
}
