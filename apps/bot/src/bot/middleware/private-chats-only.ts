import { BotContext } from '@bot/bot.types';
import { redactBotToken } from '@utils/redact';
import { Bot } from 'grammy';

const REMOVED_STATUSES = ['kicked', 'left'];

export const privateChatsOnly = (bot: Bot<BotContext>): void => {
  bot.use(async (ctx, next) => {
    const chat = ctx.chat;
    if (!chat || chat.type === 'private') return next();

    const status = ctx.myChatMember?.new_chat_member.status;
    if (status && REMOVED_STATUSES.includes(status)) return;

    await ctx.api.leaveChat(chat.id).catch((error: unknown) => {
      console.warn(`Could not leave ${chat.type} ${chat.id}:`, redactBotToken(error));
    });
  });
};
