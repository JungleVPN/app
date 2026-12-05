import type { EventEmitter } from 'node:events';

type Options = {
  target?: EventEmitter;
  log: (...args: unknown[]) => void;
};

export const registerProcessErrorHandlers = ({
  target = globalThis.process,
  log,
}: Options): void => {
  target.on('unhandledRejection', (reason: unknown) => {
    log('Unhandled promise rejection:', reason);
  });
};
