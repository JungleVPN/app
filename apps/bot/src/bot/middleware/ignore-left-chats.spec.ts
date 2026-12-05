import {
  botMembershipUpdate,
  buildOfflineBot,
  type NonChannelChat,
  otherSupergroupChat,
  privateChat,
  supergroupChat,
  textMessageUpdate,
} from '@bot/testing/telegram-fixtures';
import { describe, expect, it } from 'vitest';
import { ignoreChatsBotHasLeft } from './ignore-left-chats';

const group = supergroupChat;
const otherGroup = otherSupergroupChat;

const message = (chat: NonChannelChat) => textMessageUpdate({ chat, text: 'hello' });
const membershipChange = (chat: NonChannelChat, status: 'kicked' | 'left' | 'member') =>
  botMembershipUpdate({ chat, status });

function setup() {
  const bot = buildOfflineBot();
  const handledChatIds: number[] = [];
  ignoreChatsBotHasLeft(bot);
  bot.on('message', (ctx) => {
    handledChatIds.push(ctx.chat.id);
  });
  return { bot, handledChatIds };
}

describe('ignoreChatsBotHasLeft', () => {
  it('handles messages from chats the bot is still in', async () => {
    const { bot, handledChatIds } = setup();

    await bot.handleUpdate(message(group));

    expect(handledChatIds).toEqual([group.id]);
  });

  it('drops later messages from a group the bot was kicked from', async () => {
    const { bot, handledChatIds } = setup();

    await bot.handleUpdate(membershipChange(group, 'kicked'));
    await bot.handleUpdate(message(group));

    expect(handledChatIds).toEqual([]);
  });

  it('drops later messages from a group the bot left', async () => {
    const { bot, handledChatIds } = setup();

    await bot.handleUpdate(membershipChange(group, 'left'));
    await bot.handleUpdate(message(group));

    expect(handledChatIds).toEqual([]);
  });

  it('keeps handling messages from other chats after being kicked from one', async () => {
    const { bot, handledChatIds } = setup();

    await bot.handleUpdate(membershipChange(group, 'kicked'));
    await bot.handleUpdate(message(otherGroup));

    expect(handledChatIds).toEqual([otherGroup.id]);
  });

  it('handles messages again once the bot is re-added to the group', async () => {
    const { bot, handledChatIds } = setup();

    await bot.handleUpdate(membershipChange(group, 'kicked'));
    await bot.handleUpdate(membershipChange(group, 'member'));
    await bot.handleUpdate(message(group));

    expect(handledChatIds).toEqual([group.id]);
  });

  it('keeps handling a private chat after the user blocked the bot', async () => {
    const { bot, handledChatIds } = setup();

    await bot.handleUpdate(membershipChange(privateChat, 'kicked'));
    await bot.handleUpdate(message(privateChat));

    expect(handledChatIds).toEqual([privateChat.id]);
  });
});
