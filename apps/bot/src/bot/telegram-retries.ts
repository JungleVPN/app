import type { BotContext } from '@bot/bot.types';
import { autoRetry } from '@grammyjs/auto-retry';
import type { Bot } from 'grammy';

// Only flood waits (429) are retried, and only short ones: a Stars checkout
// must be answered within 10 seconds, and a handler must not hold a slot while
// Telegram asks for a long pause. Network and server errors are surfaced
// instead, because retrying them forever pins handlers and a retried send can
// duplicate a message that was in fact delivered.
export const installTelegramRetries = (bot: Bot<BotContext>): void => {
  bot.api.config.use(
    autoRetry({
      maxRetryAttempts: 2,
      maxDelaySeconds: 5,
      rethrowHttpErrors: true,
      rethrowInternalServerErrors: true,
    }),
  );
};
