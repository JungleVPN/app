import { EventEmitter } from 'node:events';
import { inspect } from 'node:util';
import {
  buildOfflineBot,
  otherSupergroupChat,
  privateChat,
  supergroupChat,
  textMessageUpdate,
} from '@bot/testing/telegram-fixtures';
import type { RunnerHandle } from '@grammyjs/runner';
import { GrammyError, HttpError } from 'grammy';
import type { Update } from 'grammy/types';
import { afterEach, describe, expect, it } from 'vitest';
import { startPolling } from './start-polling';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const settle = () => sleep(30);

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

const message = (chat: Parameters<typeof textMessageUpdate>[0]['chat'], text: string, id: number) =>
  textMessageUpdate({ chat, text, updateId: id });

async function setup({
  updates = [],
  maxConcurrentUpdates,
  telegramBatchSize = 100,
}: {
  updates?: Update[];
  maxConcurrentUpdates?: number;
  telegramBatchSize?: number;
} = {}) {
  const bot = buildOfflineBot();
  const apiCalls: string[] = [];
  const events: string[] = [];
  const releases = new Map<string, () => void>();
  const signals = new EventEmitter();
  const pending = [...updates];

  bot.api.config.use(async (_prev, method, payload) => {
    apiCalls.push(method);
    if (method !== 'getUpdates') return { ok: true, result: true } as never;
    const limit = 'limit' in payload && typeof payload.limit === 'number' ? payload.limit : 100;
    const batch = pending.splice(0, Math.min(limit, telegramBatchSize));
    if (batch.length > 0) return { ok: true, result: batch } as never;
    await sleep(5);
    return { ok: true, result: [] } as never;
  });

  bot.use(async (ctx) => {
    const label = ctx.message?.text ?? 'unknown';
    events.push(`start ${label}`);
    await new Promise<void>((resolve) => releases.set(label, resolve));
    events.push(`end ${label}`);
  });

  const runner: RunnerHandle = await startPolling(bot, {
    signalTarget: signals,
    ...(maxConcurrentUpdates === undefined ? {} : { maxConcurrentUpdates }),
  });

  cleanups.push(async () => {
    for (const release of releases.values()) release();
    if (runner.isRunning()) await runner.stop();
  });

  return { runner, apiCalls, events, signals, release: (label: string) => releases.get(label)?.() };
}

describe('startPolling', () => {
  it('removes any webhook before it starts fetching updates', async () => {
    const { apiCalls } = await setup();
    await settle();

    expect(apiCalls.slice(0, 2)).toEqual(['deleteWebhook', 'getUpdates']);
  });

  it('handles a slow update without blocking updates from other chats', async () => {
    const { events, release } = await setup({
      updates: [message(supergroupChat, 'slow', 1), message(privateChat, 'quick', 2)],
    });
    await settle();
    expect(events).toEqual(['start slow', 'start quick']);

    release('quick');
    await settle();

    expect(events).toEqual(['start slow', 'start quick', 'end quick']);
  });

  it('stops fetching further updates while the concurrency cap is reached', async () => {
    const { events, release } = await setup({
      maxConcurrentUpdates: 2,
      telegramBatchSize: 2,
      updates: [
        message(supergroupChat, 'one', 1),
        message(otherSupergroupChat, 'two', 2),
        message(privateChat, 'three', 3),
      ],
    });
    await settle();
    expect(events).toEqual(['start one', 'start two']);

    release('one');
    await settle();

    expect(events).toContain('start three');
  });

  it.each(['SIGINT', 'SIGTERM'])('stops polling when the process receives %s', async (signal) => {
    const { runner, signals } = await setup();
    await settle();

    signals.emit(signal);
    await runner.task();

    expect(runner.isRunning()).toBe(false);
  });
});

const TOKEN = '1234567890:AAHexampleExampleExampleExample_12345';

const networkError = () =>
  new HttpError(
    "Network request for 'deleteWebhook' failed!",
    new Error(
      `request to https://api.telegram.org/bot${TOKEN}/deleteWebhook failed, reason: read ECONNRESET`,
    ),
  );

const telegramError = (error_code: number, parameters: { retry_after?: number } = {}) =>
  new GrammyError(
    'Call to deleteWebhook failed!',
    { ok: false, error_code, description: 'failure', parameters },
    'deleteWebhook',
    {},
  );

async function attempt(failures: unknown[]) {
  const bot = buildOfflineBot();
  const apiCalls: string[] = [];
  const sleeps: number[] = [];
  const logged: unknown[][] = [];
  const remainingFailures = [...failures];

  bot.api.config.use(async (_prev, method) => {
    apiCalls.push(method);
    if (method === 'deleteWebhook' && remainingFailures.length > 0) throw remainingFailures.shift();
    if (method !== 'getUpdates') return { ok: true, result: true } as never;
    await sleep(5);
    return { ok: true, result: [] } as never;
  });

  const outcome = await startPolling(bot, {
    signalTarget: new EventEmitter(),
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
    log: (...args) => logged.push(args),
  }).then(
    (runner) => ({ runner, error: undefined }),
    (error: unknown) => ({ runner: undefined, error }),
  );

  cleanups.push(async () => {
    if (outcome.runner?.isRunning()) await outcome.runner.stop();
  });

  return { ...outcome, apiCalls, sleeps, logged };
}

describe('startPolling when Telegram is unreachable at startup', () => {
  it('retries the webhook removal after a network failure and then starts polling', async () => {
    const { runner, apiCalls } = await attempt([networkError()]);
    await settle();

    expect(apiCalls.slice(0, 3)).toEqual(['deleteWebhook', 'deleteWebhook', 'getUpdates']);
    expect(runner?.isRunning()).toBe(true);
  });

  it('retries after a Telegram server error', async () => {
    const { runner, apiCalls } = await attempt([telegramError(502)]);

    expect(apiCalls.filter((call) => call === 'deleteWebhook')).toHaveLength(2);
    expect(runner).toBeDefined();
  });

  it('waits the time Telegram asks for when it answers 429', async () => {
    const { sleeps, runner } = await attempt([telegramError(429, { retry_after: 2 })]);

    expect(sleeps).toEqual([2000]);
    expect(runner).toBeDefined();
  });

  it('backs off exponentially between failures up to a ceiling', async () => {
    const { sleeps } = await attempt(Array.from({ length: 7 }, networkError));

    expect(sleeps).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  });

  it('gives up immediately on an error retrying cannot fix, such as a bad token', async () => {
    const failure = telegramError(401);

    const { error, apiCalls, runner } = await attempt([failure]);

    expect(error).toBe(failure);
    expect(runner).toBeUndefined();
    expect(apiCalls).toEqual(['deleteWebhook']);
  });

  it('logs each retry without exposing the bot token', async () => {
    const { logged } = await attempt([networkError(), networkError()]);

    expect(logged).toHaveLength(2);
    expect(inspect(logged, { depth: 10 })).toContain('deleteWebhook');
    expect(inspect(logged, { depth: 10 })).not.toContain(TOKEN);
  });
});
