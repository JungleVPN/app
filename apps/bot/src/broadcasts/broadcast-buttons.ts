import { BroadcastButton } from '@workspace/types';
import { InlineKeyboard } from 'grammy';

export const MAX_BROADCAST_BUTTONS = 8;
const MAX_LABEL_LENGTH = 64;

export type ButtonsDirective =
  | { mode: 'keep' }
  | { mode: 'clear' }
  | { mode: 'set'; buttons: BroadcastButton[] };

export type ParsedBroadcastButtons =
  | { ok: true; text: string; buttons: ButtonsDirective }
  | { ok: false; error: string };

type TargetResult = { ok: true; button: BroadcastButton } | { ok: false; error: string };

const BUTTON_LINE = /^\[button\]\s*(.*)$/i;
const CLEAR_LINE = /^\[buttons\]\s*none\s*$/i;
const isButtonLine = (line: string) => BUTTON_LINE.test(line) || CLEAR_LINE.test(line);

const isHttpsUrl = (value: string): boolean => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const toButton = (label: string, target: string): TargetResult => {
  if (target.startsWith('query:')) {
    return {
      ok: true,
      button: { kind: 'query', label, query: target.slice('query:'.length).trim() },
    };
  }

  if (target.startsWith('webapp:')) {
    const url = target.slice('webapp:'.length).trim();
    return isHttpsUrl(url)
      ? { ok: true, button: { kind: 'webapp', label, url } }
      : { ok: false, error: `Web app button "${label}" needs an https link.` };
  }

  return isHttpsUrl(target)
    ? { ok: true, button: { kind: 'url', label, url: target } }
    : {
        ok: false,
        error: `Button "${label}": target must be an https link, webapp:<https link>, or query:<text>.`,
      };
};

const parseButtonLine = (line: string): TargetResult => {
  const body = line.replace(BUTTON_LINE, '$1');
  const separator = body.indexOf('|');
  if (separator === -1) {
    return { ok: false, error: `Button line "${line}" needs the form: [button] Label | target` };
  }

  const label = body.slice(0, separator).trim();
  const target = body.slice(separator + 1).trim();

  if (label.length === 0 || label.length > MAX_LABEL_LENGTH) {
    return { ok: false, error: `Button label must be 1-${MAX_LABEL_LENGTH} characters: "${line}"` };
  }

  return toButton(label, target);
};

export function parseBroadcastButtons(text: string): ParsedBroadcastButtons {
  const lines = text.split('\n');
  const firstButtonLine = lines.findIndex(isButtonLine);

  if (firstButtonLine === -1) return { ok: true, text, buttons: { mode: 'keep' } };

  const buttonLines = lines.slice(firstButtonLine).filter((line) => line.trim() !== '');

  if (!buttonLines.every(isButtonLine)) {
    return { ok: false, error: 'Button lines must be the last lines of the message.' };
  }

  const bodyText = lines.slice(0, firstButtonLine).join('\n').trimEnd();
  const clears = buttonLines.filter((line) => CLEAR_LINE.test(line));

  if (clears.length > 0) {
    return buttonLines.length === 1
      ? { ok: true, text: bodyText, buttons: { mode: 'clear' } }
      : { ok: false, error: '"[buttons] none" cannot be combined with other buttons.' };
  }

  if (buttonLines.length > MAX_BROADCAST_BUTTONS) {
    return { ok: false, error: `At most ${MAX_BROADCAST_BUTTONS} buttons are allowed.` };
  }

  const results = buttonLines.map(parseButtonLine);
  const failed = results.find((result) => !result.ok);
  if (failed && !failed.ok) return { ok: false, error: failed.error };

  return {
    ok: true,
    text: bodyText,
    buttons: {
      mode: 'set',
      buttons: results.flatMap((result) => (result.ok ? [result.button] : [])),
    },
  };
}

const toKeyboardButton = (button: BroadcastButton) => {
  switch (button.kind) {
    case 'url':
      return { text: button.label, url: button.url };
    case 'webapp':
      return { text: button.label, web_app: { url: button.url } };
    case 'query':
      return { text: button.label, switch_inline_query: button.query };
  }
};

export function toInlineKeyboard(buttons: BroadcastButton[]): InlineKeyboard | undefined {
  return buttons.length > 0
    ? InlineKeyboard.from(buttons.map((button) => [toKeyboardButton(button)]))
    : undefined;
}

export function resolveButtons(
  directive: ButtonsDirective,
  stored: BroadcastButton[] | null,
): BroadcastButton[] {
  switch (directive.mode) {
    case 'keep':
      return stored ?? [];
    case 'clear':
      return [];
    case 'set':
      return directive.buttons;
  }
}

const formatTarget = (button: BroadcastButton): string => {
  switch (button.kind) {
    case 'url':
      return button.url;
    case 'webapp':
      return `webapp:${button.url}`;
    case 'query':
      return `query:${button.query}`;
  }
};

export function formatBroadcastButtons(buttons: BroadcastButton[] | null): string {
  return (buttons ?? [])
    .map((button) => `[button] ${button.label} | ${formatTarget(button)}`)
    .join('\n');
}
