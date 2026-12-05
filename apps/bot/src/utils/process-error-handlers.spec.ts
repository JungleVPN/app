import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { registerProcessErrorHandlers } from './process-error-handlers';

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

    expect(logged).toEqual([['Unhandled promise rejection:', reason]]);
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
