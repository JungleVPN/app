import { describe, expect, it } from 'vitest';
import { redactBotToken } from './redact';

const TOKEN = '1234567890:AAHexampleExampleExampleExample_12345';

describe('redactBotToken', () => {
  it('hides the token inside a Telegram API url but keeps the method visible', () => {
    const url = `request to https://api.telegram.org/bot${TOKEN}/deleteWebhook failed`;

    expect(redactBotToken(url)).toBe(
      'request to https://api.telegram.org/bot[redacted]/deleteWebhook failed',
    );
  });

  it('hides a bare token', () => {
    expect(redactBotToken(`token is ${TOKEN}`)).toBe('token is [redacted]');
  });

  it('hides every occurrence', () => {
    expect(redactBotToken(`${TOKEN} and bot${TOKEN}`)).toBe('[redacted] and bot[redacted]');
  });

  it('hides a token buried in the cause of an error object', () => {
    const error = new Error('Network request failed', {
      cause: new Error(`request to https://api.telegram.org/bot${TOKEN}/getMe failed`),
    });

    expect(redactBotToken(error)).not.toContain(TOKEN);
  });

  it('keeps the error message readable after redacting', () => {
    expect(redactBotToken(new Error('Network request for deleteWebhook failed'))).toContain(
      'Network request for deleteWebhook failed',
    );
  });

  it('leaves text that merely looks like a number and colon alone', () => {
    expect(redactBotToken('at 12:30:45 chat 1:test id 123456:short')).toBe(
      'at 12:30:45 chat 1:test id 123456:short',
    );
  });
});
