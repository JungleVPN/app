import type { EventEmitter } from 'node:events';
import { redactBotToken } from './redact';

type Options = {
  target?: EventEmitter;
  log: (...args: unknown[]) => void;
};

export const registerProcessErrorHandlers = ({
  target = globalThis.process,
  log,
}: Options): void => {
  target.on('unhandledRejection', (reason: unknown) => {
    log('Unhandled promise rejection:', redactBotToken(reason));
  });
};

type ExitOptions = {
  log: (...args: unknown[]) => void;
  exit: (code: number) => void;
};

export const exitOnFailure = async (
  task: Promise<unknown>,
  { log, exit }: ExitOptions,
): Promise<void> => {
  try {
    await task;
  } catch (error) {
    log('Fatal startup error:', redactBotToken(error));
    exit(1);
  }
};
