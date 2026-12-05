import { inspect } from 'node:util';
import { BotService } from '@bot/bot.service';
import type { BotContext } from '@bot/bot.types';
import { USER_RATE_LIMIT } from '@bot/middleware/rate-limit-per-user';
import {
  botMembershipUpdate,
  type NonChannelChat,
  offlineBotInfo,
  privateChat,
  supergroupChat,
  textMessageUpdate,
} from '@bot/testing/telegram-fixtures';
import { type Bot, GrammyError, HttpError } from 'grammy';
import { afterEach, describe, expect, it, vi } from 'vitest';

type Registrar = { register: (bot: Bot<BotContext>) => void };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const TOKEN = '1234567890:AAHexampleExampleExampleExample_12345';

async function setup({
  adminId = '999',
  handlerError,
}: {
  adminId?: string;
  handlerError?: unknown;
} = {}) {
  vi.stubEnv('TELEGRAM_BOT_TOKEN', '1:test');
  vi.stubEnv('TELEGRAM_ADMIN_ID', adminId);

  const handled: Array<{ chatId: number; sessionUserId: number | undefined }> = [];
  const noop: Registrar = { register: () => undefined };
  const recordingHandler: Registrar = {
    register: (bot) => {
      bot.on('message', (ctx) => {
        if (handlerError) throw handlerError;
        handled.push({ chatId: ctx.chat.id, sessionUserId: ctx.session.userId });
        ctx.session.userId = ctx.from.id;
      });
    },
  };
  const passthrough = (_ctx: unknown, next: () => Promise<void>) => next();

  const service = new BotService(
    { init: () => undefined } as never,
    recordingHandler as never,
    noop as never,
    noop as never,
    noop as never,
    noop as never,
    noop as never,
    { i18n: passthrough } as never,
    noop as never,
    noop as never,
    noop as never,
  );
  service.bot.botInfo = offlineBotInfo;
  await service.onModuleInit();

  const sendMessage = (fromId: number, chat: NonChannelChat = privateChat) =>
    service.bot.handleUpdate(textMessageUpdate({ chat, text: 'hi', fromId }));

  return { service, handled, sendMessage };
}

describe('BotService update pipeline', () => {
  it('drops a user’s updates beyond the rate limit before any handler runs', async () => {
    const { handled, sendMessage } = await setup();

    for (let i = 0; i < USER_RATE_LIMIT.limit + 5; i++) await sendMessage(1);

    expect(handled).toHaveLength(USER_RATE_LIMIT.limit);
  });

  it('does not rate limit the admin', async () => {
    const { handled, sendMessage } = await setup({ adminId: '999' });

    for (let i = 0; i < USER_RATE_LIMIT.limit + 5; i++) await sendMessage(999);

    expect(handled).toHaveLength(USER_RATE_LIMIT.limit + 5);
  });

  it('ignores updates from a group the bot was kicked from', async () => {
    const { service, handled, sendMessage } = await setup();

    await service.bot.handleUpdate(botMembershipUpdate({ chat: supergroupChat, status: 'kicked' }));
    await sendMessage(1, supergroupChat);

    expect(handled).toEqual([]);
  });

  it('keeps one session per chat across updates', async () => {
    const { handled, sendMessage } = await setup();

    await sendMessage(1);
    await sendMessage(1);

    expect(handled.map((entry) => entry.sessionUserId)).toEqual([undefined, 1]);
  });

  it.each([
    [
      'a network failure',
      new HttpError(
        'Network request failed',
        new Error(`request to https://api.telegram.org/bot${TOKEN}/sendMessage failed`),
      ),
    ],
    [
      'a Telegram API error',
      new GrammyError(
        'Call failed',
        { ok: false, error_code: 400, description: `bad request for bot${TOKEN}` },
        'sendMessage',
        {},
      ),
    ],
    ['an unexpected error', new Error(`boom with bot${TOKEN}`)],
  ])('keeps the bot token out of the logs when a handler fails with %s', async (_name, failure) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { service, sendMessage } = await setup({ handlerError: failure });

    const botError = await sendMessage(1).then(
      () => undefined,
      (error: unknown) => error,
    );
    await service.bot.errorHandler(botError as Parameters<typeof service.bot.errorHandler>[0]);

    expect(log).toHaveBeenCalled();
    expect(inspect(log.mock.calls, { depth: 10 })).not.toContain(TOKEN);
  });
});
