import { BotContext } from '@bot/bot.types';
import { redactBotToken } from '@utils/redact';
import { publicChannelUsername } from '@workspace/types';
import { Bot } from 'grammy';

const REMOVED_STATUSES = ['kicked', 'left'];

/**
 * The channel trial users have to join. The bot must stay an admin there to read
 * who is subscribed.
 */
const isRequiredChannel = (chat: { username?: string }): boolean => {
  const required = publicChannelUsername(process.env.TELEGRAM_CHANNEL_URL);
  return !!required && chat.username?.toLowerCase() === required.toLowerCase();
};

export const privateChatsOnly = (bot: Bot<BotContext>): void => {
  bot.use(async (ctx, next) => {
    const chat = ctx.chat;
    if (!chat || chat.type === 'private') return next();

    const status = ctx.myChatMember?.new_chat_member.status;
    if (status && REMOVED_STATUSES.includes(status)) return;
    if (isRequiredChannel(chat)) return;
    // A channel's inbox cannot be left on its own, only together with the channel.
    if ('is_direct_messages' in chat && chat.is_direct_messages) return;

    await ctx.api.leaveChat(chat.id).catch((error: unknown) => {
      console.warn(`Could not leave ${chat.type} ${chat.id}:`, redactBotToken(error));
    });
  });
};
