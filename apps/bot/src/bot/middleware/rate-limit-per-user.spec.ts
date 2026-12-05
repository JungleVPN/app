import {
  buildOfflineBot,
  pollStateUpdate,
  preCheckoutQueryUpdate,
  privateChat,
  successfulPaymentUpdate,
  textMessageUpdate,
} from '@bot/testing/telegram-fixtures';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rateLimitPerUser } from './rate-limit-per-user';

const LIMIT = 3;
const WINDOW_MS = 10_000;
const START_TIME = new Date('2026-12-05T10:00:00Z');

const messageFrom = (fromId: number) =>
  textMessageUpdate({ chat: privateChat, text: 'hello', fromId });

function setup(options: { exemptUserIds?: number[] } = {}) {
  const bot = buildOfflineBot();
  const handledFor: Array<number | undefined> = [];
  rateLimitPerUser(bot, { limit: LIMIT, windowMs: WINDOW_MS, ...options });
  bot.use((ctx) => {
    handledFor.push(ctx.from?.id);
  });
  return { bot, handledFor };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START_TIME);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('rateLimitPerUser', () => {
  it('handles updates from a user up to the limit', async () => {
    const { bot, handledFor } = setup();

    for (let i = 0; i < LIMIT; i++) await bot.handleUpdate(messageFrom(1));

    expect(handledFor).toEqual([1, 1, 1]);
  });

  it('silently drops updates beyond the limit within the window', async () => {
    const { bot, handledFor } = setup();

    for (let i = 0; i < LIMIT + 5; i++) await bot.handleUpdate(messageFrom(1));

    expect(handledFor).toHaveLength(LIMIT);
  });

  it('limits each user independently', async () => {
    const { bot, handledFor } = setup();

    for (let i = 0; i < LIMIT + 2; i++) await bot.handleUpdate(messageFrom(1));
    await bot.handleUpdate(messageFrom(2));

    expect(handledFor).toEqual([1, 1, 1, 2]);
  });

  it('keeps dropping until the window has fully elapsed', async () => {
    const { bot, handledFor } = setup();
    for (let i = 0; i < LIMIT; i++) await bot.handleUpdate(messageFrom(1));

    vi.setSystemTime(START_TIME.getTime() + WINDOW_MS - 1);
    await bot.handleUpdate(messageFrom(1));

    expect(handledFor).toHaveLength(LIMIT);
  });

  it('accepts updates again once the window has elapsed', async () => {
    const { bot, handledFor } = setup();
    for (let i = 0; i < LIMIT + 2; i++) await bot.handleUpdate(messageFrom(1));

    vi.setSystemTime(START_TIME.getTime() + WINDOW_MS);
    await bot.handleUpdate(messageFrom(1));

    expect(handledFor).toHaveLength(LIMIT + 1);
  });

  it('never drops a pre-checkout query, which Telegram needs answered within seconds', async () => {
    const { bot, handledFor } = setup();
    for (let i = 0; i < LIMIT + 2; i++) await bot.handleUpdate(messageFrom(1));

    await bot.handleUpdate(preCheckoutQueryUpdate({ fromId: 1 }));

    expect(handledFor).toHaveLength(LIMIT + 1);
  });

  it('never drops a successful payment notification', async () => {
    const { bot, handledFor } = setup();
    for (let i = 0; i < LIMIT + 2; i++) await bot.handleUpdate(messageFrom(1));

    await bot.handleUpdate(successfulPaymentUpdate({ fromId: 1 }));

    expect(handledFor).toHaveLength(LIMIT + 1);
  });

  it('does not count payment updates against the user limit', async () => {
    const { bot, handledFor } = setup();
    for (let i = 0; i < LIMIT + 2; i++)
      await bot.handleUpdate(preCheckoutQueryUpdate({ fromId: 1 }));

    await bot.handleUpdate(messageFrom(1));

    expect(handledFor).toHaveLength(LIMIT + 3);
  });

  it('never limits exempt users such as the admin', async () => {
    const { bot, handledFor } = setup({ exemptUserIds: [42] });

    for (let i = 0; i < LIMIT + 5; i++) await bot.handleUpdate(messageFrom(42));

    expect(handledFor).toHaveLength(LIMIT + 5);
  });

  it('still limits users who are not exempt when others are', async () => {
    const { bot, handledFor } = setup({ exemptUserIds: [42] });

    for (let i = 0; i < LIMIT + 5; i++) await bot.handleUpdate(messageFrom(7));

    expect(handledFor).toHaveLength(LIMIT);
  });

  it('passes through updates that have no sender', async () => {
    const { bot, handledFor } = setup();

    for (let i = 0; i < LIMIT + 5; i++) await bot.handleUpdate(pollStateUpdate());

    expect(handledFor).toHaveLength(LIMIT + 5);
  });
});
