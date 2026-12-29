import { BotContext } from '@bot/bot.types';
import { Bot } from 'grammy';
import type { BotFullInfo, Chat, Update, User } from 'grammy/types';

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

export const offlineBotInfo: BotFullInfo = {
  ...botUser,
  is_bot: true,
  username: 'test_bot',
  can_join_groups: true,
  can_read_all_group_messages: false,
  supports_guest_queries: false,
  supports_inline_queries: false,
  needs_inline_query_location: false,
  can_connect_to_business: false,
  has_main_web_app: false,
  has_topics_enabled: false,
  allows_users_to_create_topics: false,
  has_topic_sidebar: false,
  can_manage_bots: false,
  supports_join_request_queries: false,
};

export const buildOfflineBot = (): Bot<BotContext> =>
  new Bot<BotContext>('1:test', { botInfo: offlineBotInfo });

const userWithId = (id: number): User => ({ id, is_bot: false, first_name: 'Eve' });

export const textMessageUpdate = ({
  chat,
  text,
  entities,
  fromId = 777_000,
  updateId = 1,
}: {
  chat: NonChannelChat;
  text: string;
  entities?: Array<{ type: 'bot_command'; offset: number; length: number }>;
  fromId?: number;
  updateId?: number;
}): Update => ({
  update_id: updateId,
  message: {
    message_id: 10,
    date: 0,
    chat,
    from: userWithId(fromId),
    text,
    entities,
  },
});

export const inlineQueryUpdate = ({
  fromId,
  query,
}: {
  fromId: number;
  query: string;
}): Update => ({
  update_id: 5,
  inline_query: { id: 'inline-1', from: userWithId(fromId), query, offset: '' },
});

export const pollStateUpdate = (): Update => ({
  update_id: 6,
  poll: {
    id: 'poll-1',
    question: 'Question?',
    options: [{ persistent_id: 'option-1', text: 'Yes', voter_count: 0 }],
    total_voter_count: 0,
    is_closed: false,
    is_anonymous: false,
    type: 'regular',
    allows_multiple_answers: false,
    allows_revoting: false,
    members_only: false,
  },
});

export const preCheckoutQueryUpdate = ({ fromId }: { fromId: number }): Update => ({
  update_id: 3,
  pre_checkout_query: {
    id: 'checkout-1',
    from: userWithId(fromId),
    currency: 'XTR',
    total_amount: 100,
    invoice_payload: '{}',
  },
});

export const successfulPaymentUpdate = ({ fromId }: { fromId: number }): Update => ({
  update_id: 4,
  message: {
    message_id: 11,
    date: 0,
    chat: { id: fromId, type: 'private', first_name: 'Eve' },
    from: userWithId(fromId),
    successful_payment: {
      currency: 'XTR',
      total_amount: 100,
      invoice_payload: '{}',
      telegram_payment_charge_id: 'charge-1',
      provider_payment_charge_id: 'provider-1',
    },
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

/** What Telegram sends when the bot is made an admin of a channel. */
export const botPromotedInChannelUpdate = (username: string): Update => ({
  update_id: 5,
  my_chat_member: {
    chat: { id: -1002000000001, type: 'channel', title: 'Channel', username },
    from: { id: 1000, is_bot: false, first_name: 'Admin' },
    date: 0,
    old_chat_member: { status: 'left', user: botUser },
    new_chat_member: {
      status: 'administrator',
      user: botUser,
      can_be_edited: false,
      is_anonymous: false,
      can_manage_chat: true,
      can_delete_messages: false,
      can_manage_video_chats: false,
      can_restrict_members: false,
      can_promote_members: false,
      can_change_info: false,
      can_invite_users: false,
      can_post_stories: false,
      can_edit_stories: false,
      can_delete_stories: false,
      can_send_welcome_messages: false,
    },
  },
});
