import { BotContext } from '@bot/bot.types';
import { Bot } from 'grammy';
import type { Chat, Update, User, UserFromGetMe } from 'grammy/types';

export type NonChannelChat = Exclude<Chat, Chat.ChannelChat>;

export const privateChat: Chat.PrivateChat = { id: 777_000, type: 'private', first_name: 'Eve' };

export const supergroupChat: Chat.SupergroupChat = {
  id: -1_003_418_693_856,
  type: 'supergroup',
  title: 'Group',
};

export const otherSupergroupChat: Chat.SupergroupChat = {
  id: -1_001_111_111_111,
  type: 'supergroup',
  title: 'Other',
};

const botUser: User = { id: 1, is_bot: true, first_name: 'Bot' };

const botInfo: UserFromGetMe = {
  ...botUser,
  is_bot: true,
  username: 'test_bot',
  can_join_groups: true,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
  can_connect_to_business: false,
  has_main_web_app: false,
  has_topics_enabled: false,
  allows_users_to_create_topics: false,
  can_manage_bots: false,
};

export const buildOfflineBot = (): Bot<BotContext> => new Bot<BotContext>('1:test', { botInfo });

export const textMessageUpdate = ({
  chat,
  text,
  entities,
}: {
  chat: NonChannelChat;
  text: string;
  entities?: Array<{ type: 'bot_command'; offset: number; length: number }>;
}): Update => ({
  update_id: 1,
  message: {
    message_id: 10,
    date: 0,
    chat,
    from: { id: 777_000, is_bot: false, first_name: 'Eve' },
    text,
    entities,
  },
});

export const botMembershipUpdate = ({
  chat,
  status,
}: {
  chat: NonChannelChat;
  status: 'kicked' | 'left' | 'member';
}): Update => ({
  update_id: 2,
  my_chat_member: {
    chat,
    from: { id: 1000, is_bot: false, first_name: 'Admin' },
    date: 0,
    old_chat_member: { status: 'member', user: botUser },
    new_chat_member:
      status === 'kicked' ? { status, user: botUser, until_date: 0 } : { status, user: botUser },
  },
});
