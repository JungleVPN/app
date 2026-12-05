import { EventEmitter } from 'node:events';
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { exitOnFailure, registerProcessErrorHandlers } from './process-error-handlers';

const TOKEN = '1234567890:AAHexampleExampleExampleExample_12345';

function setup() {
  const target = new EventEmitter();
  const logged: unknown[][] = [];
  registerProcessErrorHandlers({ target, log: (...args) => logged.push(args) });
  return { target, logged };
}

describe('registerProcessErrorHandlers', () => {
  it('logs the reason of an unhandled rejection', () => {
    const { target, logged } = setup();
    const reason = new Error('403: bot was kicked from the supergroup chat');

    target.emit('unhandledRejection', reason);

    expect(logged).toEqual([
      ['Unhandled promise rejection:', expect.stringContaining('403: bot was kicked')],
    ]);
  });

  it('never logs a bot token carried by the rejection', () => {
    const { target, logged } = setup();
    const reason = new Error(`request to https://api.telegram.org/bot${TOKEN}/getMe failed`);

    target.emit('unhandledRejection', reason);

    expect(inspect(logged, { depth: 10 })).not.toContain(TOKEN);
  });

  it('keeps a listener registered so Node does not exit on an unhandled rejection', () => {
    const { target } = setup();

    expect(target.listenerCount('unhandledRejection')).toBe(1);
  });

  it('keeps logging every rejection, not only the first', () => {
    const { target, logged } = setup();

    target.emit('unhandledRejection', 'first');
    target.emit('unhandledRejection', 'second');

    expect(logged).toEqual([
      ['Unhandled promise rejection:', 'first'],
      ['Unhandled promise rejection:', 'second'],
    ]);
  });

  it('registers on the real process when no target is given', () => {
    const before = process.listeners('unhandledRejection');

    registerProcessErrorHandlers({ log: () => undefined });

    const added = process.listeners('unhandledRejection').filter((l) => !before.includes(l));
    for (const listener of added) process.off('unhandledRejection', listener);
    expect(added).toHaveLength(1);
  });

  it('leaves uncaught exceptions alone so the process still fails fast', () => {
    const { target } = setup();

    expect(target.listenerCount('uncaughtException')).toBe(0);
  });
});

describe('exitOnFailure', () => {
  const setupExit = () => {
    const logged: unknown[][] = [];
    const exitCodes: number[] = [];
    const options = {
      log: (...args: unknown[]) => logged.push(args),
      exit: (code: number) => exitCodes.push(code),
    };
    return { logged, exitCodes, options };
  };

  it('leaves the process running when the task succeeds', async () => {
    const { logged, exitCodes, options } = setupExit();

    await exitOnFailure(Promise.resolve('started'), options);

    expect(exitCodes).toEqual([]);
    expect(logged).toEqual([]);
  });

  it('logs the failure and exits non-zero so the supervisor can restart the service', async () => {
    const { logged, exitCodes, options } = setupExit();

    await exitOnFailure(
      Promise.reject(new Error('Network request for deleteWebhook failed')),
      options,
    );

    expect(exitCodes).toEqual([1]);
    expect(logged).toEqual([
      ['Fatal startup error:', expect.stringContaining('Network request for deleteWebhook failed')],
    ]);
  });

  it('never logs a bot token carried by the failure', async () => {
    const { logged, options } = setupExit();

    await exitOnFailure(
      Promise.reject(new Error(`request to https://api.telegram.org/bot${TOKEN}/deleteWebhook`)),
      options,
    );

    expect(inspect(logged, { depth: 10 })).not.toContain(TOKEN);
  });
});
