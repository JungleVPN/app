import { inspect } from 'node:util';
import { BotService } from '@bot/bot.service';
import type { BotContext } from '@bot/bot.types';
import { USER_RATE_LIMIT } from '@bot/middleware/rate-limit-per-user';
import {
  botMembershipUpdate,
  botPromotedInChannelUpdate,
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
  vi.useRealTimers();
});

const TOKEN = '1234567890:AAHexampleExampleExampleExample_12345';

type Transport = (method: string) => unknown;

async function setup({
  adminId = '999',
  handlerError,
  transport = () => ({ ok: true, result: true }),
  trackBotError = vi.fn(),
}: {
  adminId?: string;
  handlerError?: unknown;
  transport?: Transport;
  trackBotError?: ReturnType<typeof vi.fn>;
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
    { trackBotError } as never,
  );
  service.bot.botInfo = offlineBotInfo;
  const apiCalls: string[] = [];
  service.bot.api.config.use((_prev, method) => {
    apiCalls.push(method);
    return Promise.resolve(transport(method) as never);
  });
  await service.onModuleInit();

  const sendMessage = (fromId: number, chat: NonChannelChat = privateChat) =>
    service.bot.handleUpdate(textMessageUpdate({ chat, text: 'hi', fromId }));

  return { service, handled, sendMessage, apiCalls };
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

  it('leaves a group as soon as someone adds the bot to it', async () => {
    const { service, apiCalls } = await setup();

    await service.bot.handleUpdate(botMembershipUpdate({ chat: supergroupChat, status: 'member' }));

    expect(apiCalls).toEqual(['leaveChat']);
  });

  it('ignores a message from a group and leaves that group', async () => {
    const { handled, sendMessage, apiCalls } = await setup();

    await sendMessage(1, supergroupChat);

    expect(handled).toEqual([]);
    expect(apiCalls).toEqual(['leaveChat']);
  });

  it('does not try to leave a group it was already removed from', async () => {
    const { service, apiCalls } = await setup();

    await service.bot.handleUpdate(botMembershipUpdate({ chat: supergroupChat, status: 'kicked' }));

    expect(apiCalls).toEqual([]);
  });

  it('keeps ignoring a group when Telegram refuses to let the bot leave it', async () => {
    const { handled, sendMessage, apiCalls } = await setup({
      transport: () => ({ ok: false, error_code: 400, description: 'Bad Request' }),
    });

    await expect(sendMessage(1, supergroupChat)).resolves.toBeUndefined();
    expect(handled).toEqual([]);
    expect(apiCalls).toEqual(['leaveChat']);
  });

  it('stays in the channel that trial users have to join', async () => {
    vi.stubEnv('TELEGRAM_CHANNEL_URL', 'https://t.me/in_the_jungle');
    const { service, apiCalls } = await setup();

    await service.bot.handleUpdate(botPromotedInChannelUpdate('In_The_Jungle'));

    expect(apiCalls).toEqual([]);
  });

  it('leaves any other channel', async () => {
    vi.stubEnv('TELEGRAM_CHANNEL_URL', 'https://t.me/in_the_jungle');
    const { service, apiCalls } = await setup();

    await service.bot.handleUpdate(botPromotedInChannelUpdate('someone_elses_channel'));

    expect(apiCalls).toEqual(['leaveChat']);
  });

  it('does not try to leave a channel’s direct messages, which Telegram refuses', async () => {
    const { handled, sendMessage, apiCalls } = await setup();

    await sendMessage(1, { ...supergroupChat, is_direct_messages: true });

    expect(handled).toEqual([]);
    expect(apiCalls).toEqual([]);
  });

  it('handles messages in a private chat', async () => {
    const { handled, sendMessage, apiCalls } = await setup();

    await sendMessage(1, privateChat);

    expect(handled.map((entry) => entry.chatId)).toEqual([privateChat.id]);
    expect(apiCalls).toEqual([]);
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

describe('BotService error tracking', () => {
  it('reports a failed handler with the user who hit it', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const trackBotError = vi.fn();
    const { service, sendMessage } = await setup({
      handlerError: new Error(`boom with bot${TOKEN}`),
      trackBotError,
    });

    const botError = await sendMessage(42).then(
      () => undefined,
      (error: unknown) => error,
    );
    await service.bot.errorHandler(botError as Parameters<typeof service.bot.errorHandler>[0]);

    expect(trackBotError).toHaveBeenCalledWith({
      kind: 'handler_failed',
      telegramId: 42,
      reason: expect.any(String),
    });
    expect(inspect(trackBotError.mock.calls)).not.toContain(TOKEN);
  });
});

describe('BotService Telegram flood handling', () => {
  const floodWait = (retryAfter: number) => ({
    ok: false,
    error_code: 429,
    description: 'Too Many Requests',
    parameters: { retry_after: retryAfter },
  });

  it('waits out a short flood wait and retries the call', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const responses = [floodWait(1), { ok: true, result: true }];
    const { service, apiCalls } = await setup({ transport: () => responses.shift() });

    const answered = service.bot.api.answerPreCheckoutQuery('checkout-1', true);
    await vi.advanceTimersByTimeAsync(1000);

    await expect(answered).resolves.toBe(true);
    expect(apiCalls).toEqual(['answerPreCheckoutQuery', 'answerPreCheckoutQuery']);
  });

  it('does not hold a call for a long flood wait that would outlive a payment deadline', async () => {
    const { service, apiCalls } = await setup({ transport: () => floodWait(60) });

    await expect(service.bot.api.answerPreCheckoutQuery('checkout-1', true)).rejects.toBeInstanceOf(
      GrammyError,
    );
    expect(apiCalls).toHaveLength(1);
  });

  it('gives up after a few flood waits instead of retrying forever', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { service, apiCalls } = await setup({ transport: () => floodWait(1) });

    const answered = service.bot.api
      .answerPreCheckoutQuery('checkout-1', true)
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await answered).toBeInstanceOf(GrammyError);
    expect(apiCalls.length).toBeLessThanOrEqual(3);
  });

  it('does not retry a server error, which could duplicate a message that was delivered', async () => {
    const { service, apiCalls } = await setup({
      transport: () => ({ ok: false, error_code: 502, description: 'Bad Gateway' }),
    });

    await expect(service.bot.api.sendMessage(1, 'hi')).rejects.toBeInstanceOf(GrammyError);
    expect(apiCalls).toHaveLength(1);
  });

  it('surfaces a network failure instead of retrying forever and holding the handler', async () => {
    const failure = new HttpError('Network request failed', new Error('ECONNRESET'));
    const { service, apiCalls } = await setup({
      transport: () => {
        throw failure;
      },
    });

    await expect(service.bot.api.sendMessage(1, 'hi')).rejects.toBe(failure);
    expect(apiCalls).toHaveLength(1);
  });
});
