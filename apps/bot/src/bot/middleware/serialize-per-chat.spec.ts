import {
  buildOfflineBot,
  inlineQueryUpdate,
  privateChat,
  supergroupChat,
  textMessageUpdate,
} from '@bot/testing/telegram-fixtures';
import { describe, expect, it } from 'vitest';
import { serializePerChat } from './serialize-per-chat';

const settle = () => new Promise((resolve) => setImmediate(resolve));

function setup() {
  const bot = buildOfflineBot();
  const events: string[] = [];
  const releases = new Map<string, () => void>();
  bot.use(serializePerChat());
  bot.use(async (ctx) => {
    const label = ctx.message?.text ?? ctx.inlineQuery?.query ?? 'unknown';
    events.push(`start ${label}`);
    await new Promise<void>((resolve) => releases.set(label, resolve));
    events.push(`end ${label}`);
  });
  const release = (label: string) => releases.get(label)?.();
  return { bot, events, release };
}

const privateMessage = (text: string) => textMessageUpdate({ chat: privateChat, text });
const groupMessage = (text: string) => textMessageUpdate({ chat: supergroupChat, text });

describe('serializePerChat', () => {
  it('runs updates from the same chat one after another', async () => {
    const { bot, events, release } = setup();

    const first = bot.handleUpdate(privateMessage('A'));
    const second = bot.handleUpdate(privateMessage('B'));
    await settle();
    expect(events).toEqual(['start A']);

    release('A');
    await settle();
    expect(events).toEqual(['start A', 'end A', 'start B']);

    release('B');
    await Promise.all([first, second]);
    expect(events).toEqual(['start A', 'end A', 'start B', 'end B']);
  });

  it('lets updates from different chats run at the same time', async () => {
    const { bot, events, release } = setup();

    const first = bot.handleUpdate(groupMessage('A'));
    const second = bot.handleUpdate(privateMessage('B'));
    await settle();

    expect(events).toEqual(['start A', 'start B']);

    release('A');
    release('B');
    await Promise.all([first, second]);
  });

  it('runs an inline query one after another with the same user’s private chat updates', async () => {
    const { bot, events, release } = setup();

    const message = bot.handleUpdate(privateMessage('A'));
    const inline = bot.handleUpdate(inlineQueryUpdate({ fromId: privateChat.id, query: 'B' }));
    await settle();
    expect(events).toEqual(['start A']);

    release('A');
    await settle();
    expect(events).toEqual(['start A', 'end A', 'start B']);

    release('B');
    await Promise.all([message, inline]);
  });
});
