import { BotContext } from '@bot/bot.types';
import { Bot } from 'grammy';

export const USER_RATE_LIMIT = { limit: 20, windowMs: 10_000 } as const;

type Options = {
  limit: number;
  windowMs: number;
  exemptUserIds?: readonly number[];
};

type Window = { startedAt: number; count: number };

export const rateLimitPerUser = (
  bot: Bot<BotContext>,
  { limit, windowMs, exemptUserIds = [] }: Options,
): void => {
  const windows = new Map<number, Window>();

  bot.use((ctx, next) => {
    const userId = ctx.from?.id;
    if (userId === undefined) return next();
    if (exemptUserIds.includes(userId)) return next();
    if (ctx.has(['pre_checkout_query', 'message:successful_payment'])) return next();

    const now = Date.now();
    const current = windows.get(userId);
    const active =
      current && now - current.startedAt < windowMs ? current : { startedAt: now, count: 0 };

    if (active.count >= limit) return;

    windows.set(userId, { ...active, count: active.count + 1 });
    return next();
  });
};
