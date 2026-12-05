import { BotContext } from '@bot/bot.types';
import { Bot } from 'grammy';

const LEFT_STATUSES = ['kicked', 'left'];

export const ignoreChatsBotHasLeft = (bot: Bot<BotContext>): void => {
  const leftChatIds = new Set<number>();

  bot.use((ctx, next) => {
    const chat = ctx.chat;
    if (!chat) return next();

    if (ctx.myChatMember && chat.type !== 'private') {
      const hasLeft = LEFT_STATUSES.includes(ctx.myChatMember.new_chat_member.status);
      if (hasLeft) leftChatIds.add(chat.id);
      else leftChatIds.delete(chat.id);
      return next();
    }

    if (leftChatIds.has(chat.id)) return;
    return next();
  });
};
