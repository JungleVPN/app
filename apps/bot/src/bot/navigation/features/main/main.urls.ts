import * as process from 'node:process';
import { BotContext } from '@bot/bot.types';
import { withReferral } from '@bot/utils/utils';

export const buildConnectUrl = (ctx: BotContext): string =>
  withReferral(ctx, process.env.TMA_APP_URL || 'https://miniapp.thejungle.pro');

export const buildPaymentUrl = (ctx: BotContext): string =>
  withReferral(
    ctx,
    process.env.TMA_APP_PAYMENT_URL || 'https://app.thejungle.pro/profile/payments',
  );
