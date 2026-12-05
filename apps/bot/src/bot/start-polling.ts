import type { EventEmitter } from 'node:events';
import { BotContext } from '@bot/bot.types';
import { type RunnerHandle, run } from '@grammyjs/runner';
import { redactBotToken } from '@utils/redact';
import { Bot, GrammyError, HttpError } from 'grammy';

const DEFAULT_MAX_CONCURRENT_UPDATES = 50;
const STOP_SIGNALS = ['SIGINT', 'SIGTERM'];
const INITIAL_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30_000;

type Options = {
  signalTarget?: EventEmitter;
  maxConcurrentUpdates?: number;
  sleep?: (ms: number) => Promise<void>;
  log?: (...args: unknown[]) => void;
};

type Retry = { delayMs: number; nextBackoffMs: number };

const planRetry = (error: unknown, backoffMs: number): Retry | undefined => {
  const backoff = { delayMs: backoffMs, nextBackoffMs: Math.min(MAX_BACKOFF_MS, backoffMs * 2) };
  if (error instanceof HttpError) return backoff;
  if (!(error instanceof GrammyError)) return undefined;
  if (error.error_code >= 500) return backoff;
  if (error.error_code !== 429) return undefined;

  const retryAfter = error.parameters.retry_after;
  if (typeof retryAfter !== 'number') return backoff;
  return { delayMs: retryAfter * 1000, nextBackoffMs: INITIAL_BACKOFF_MS };
};

const withRetries = async <T>(
  task: () => Promise<T>,
  { sleep, log }: Required<Pick<Options, 'sleep' | 'log'>>,
  backoffMs = INITIAL_BACKOFF_MS,
): Promise<T> => {
  try {
    return await task();
  } catch (error) {
    const retry = planRetry(error, backoffMs);
    if (!retry) throw error;

    const reason = error instanceof Error ? redactBotToken(error.message) : 'unknown error';
    log(`Telegram call failed (${reason}); retrying in ${retry.delayMs}ms`);
    await sleep(retry.delayMs);
    return withRetries(task, { sleep, log }, retry.nextBackoffMs);
  }
};

export const startPolling = async (
  bot: Bot<BotContext>,
  {
    signalTarget = globalThis.process,
    maxConcurrentUpdates = DEFAULT_MAX_CONCURRENT_UPDATES,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log = console.warn,
  }: Options = {},
): Promise<RunnerHandle> => {
  await withRetries(() => bot.api.deleteWebhook(), { sleep, log });

  const runner = run(bot, { sink: { concurrency: maxConcurrentUpdates } });

  for (const signal of STOP_SIGNALS) {
    signalTarget.once(signal, () => {
      if (runner.isRunning()) void runner.stop();
    });
  }

  return runner;
};
