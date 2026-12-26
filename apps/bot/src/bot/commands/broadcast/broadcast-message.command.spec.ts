import { afterEach, describe, expect, it, vi } from 'vitest';
import { BroadcastMessageCommand } from './broadcast-message.command';

const ADMIN_ID = 1;

const sendCommand = async (text: string) => {
  vi.stubEnv('TELEGRAM_ADMIN_ID', String(ADMIN_ID));

  const remna = { getAllUsers: vi.fn().mockResolvedValue([]) };
  const broadcasts = { create: vi.fn().mockResolvedValue({ id: 7, messageText: 'Hello' }) };
  const reply = vi.fn().mockResolvedValue({});
  const handlers: Array<(ctx: unknown) => Promise<void>> = [];
  const bot = {
    on: vi.fn(),
    command: (_name: string, handler: (ctx: unknown) => Promise<void>) => handlers.push(handler),
  };

  new BroadcastMessageCommand(remna as never, broadcasts as never, {} as never).register(
    bot as never,
  );
  await handlers[0]?.({ from: { id: ADMIN_ID }, message: { text }, reply });

  return { reply, create: broadcasts.create };
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('/message', () => {
  it('replies with an error and starts no broadcast for an unknown audience', async () => {
    const { reply, create } = await sendCommand('/message pay first\nHello');

    expect(reply).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('Unknown audience "pay first"'),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('starts a broadcast when no audience word is given', async () => {
    const { create } = await sendCommand('/message\nHello');

    expect(create).toHaveBeenCalledExactlyOnceWith('Hello', null);
  });
});
