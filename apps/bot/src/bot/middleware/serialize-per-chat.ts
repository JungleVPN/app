import { sequentialize } from '@grammyjs/runner';
import type { Context } from 'grammy';

export const sessionKey = (ctx: Pick<Context, 'chat' | 'from'>): string | undefined =>
  ctx.chat?.id.toString() ?? ctx.from?.id.toString();

export const serializePerChat = () => sequentialize(sessionKey);
