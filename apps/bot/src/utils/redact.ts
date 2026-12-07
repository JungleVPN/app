import { inspect } from 'node:util';

const BOT_TOKEN_PATTERN = /(bot)?\d{5,}:[A-Za-z0-9_-]{30,}/g;

export const redactBotToken = (value: unknown): string => {
  const text = typeof value === 'string' ? value : inspect(value, { depth: 6 });
  return text.replace(BOT_TOKEN_PATTERN, '$1[redacted]');
};

export const errorReason = (error: unknown): string =>
  redactBotToken(error instanceof Error ? error.message : error);
