import { BroadcastButton, BroadcastButtonStyle } from '@workspace/types';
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

const COLOUR_STYLES: Record<string, BroadcastButtonStyle> = {
  blue: 'primary',
  green: 'success',
  red: 'danger',
};
const COLOUR_NAMES = Object.keys(COLOUR_STYLES);

const BUTTON_LINE = /^\[button(?::(\w+))?\]\s*(.*)$/i;
const CLEAR_LINE = /^\[buttons\]\s*none\s*$/i;
const isButtonLine = (line: string) => BUTTON_LINE.test(line) || CLEAR_LINE.test(line);

const isHttpsUrl = (value: string): boolean => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const isTelegramLink = (value: string): boolean => {
  const host = new URL(value).hostname;
  return host === 't.me' || host === 'telegram.me' || host.endsWith('.t.me');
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
    if (!isHttpsUrl(url)) {
      return { ok: false, error: `Web app button "${label}" needs an https link.` };
    }
    return isTelegramLink(url)
      ? {
          ok: false,
          error: `Button "${label}": Telegram rejects t.me links in web app buttons. Use a plain link: [button] ${label} | ${url}`,
        }
      : { ok: true, button: { kind: 'webapp', label, url } };
  }

  return isHttpsUrl(target)
    ? { ok: true, button: { kind: 'url', label, url: target } }
    : {
        ok: false,
        error: `Button "${label}": target must be an https link, webapp:<https link>, or query:<text>.`,
      };
};

const parseButtonLine = (line: string): TargetResult => {
  const [, colour, body = ''] = line.match(BUTTON_LINE) ?? [];
  const style = colour ? COLOUR_STYLES[colour.toLowerCase()] : undefined;
  if (colour && !style) {
    return {
      ok: false,
      error: `Unknown button colour "${colour}". Use ${COLOUR_NAMES.join(', ')}.`,
    };
  }

  const separator = body.indexOf('|');
  if (separator === -1) {
    return { ok: false, error: `Button line "${line}" needs the form: [button] Label | target` };
  }

  const label = body.slice(0, separator).trim();
  const target = body.slice(separator + 1).trim();

  if (label.length === 0 || label.length > MAX_LABEL_LENGTH) {
    return { ok: false, error: `Button label must be 1-${MAX_LABEL_LENGTH} characters: "${line}"` };
  }

  const result = toButton(label, target);
  return result.ok && style ? { ok: true, button: { ...result.button, style } } : result;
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
  const style = button.style ? { style: button.style } : {};

  switch (button.kind) {
    case 'url':
      return { text: button.label, url: button.url, ...style };
    case 'webapp':
      return { text: button.label, web_app: { url: button.url }, ...style };
    case 'query':
      return { text: button.label, switch_inline_query: button.query, ...style };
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

const formatTag = (button: BroadcastButton): string => {
  const colour = COLOUR_NAMES.find((name) => COLOUR_STYLES[name] === button.style);
  return colour ? `[button:${colour}]` : '[button]';
};

export function formatBroadcastButtons(buttons: BroadcastButton[] | null): string {
  return (buttons ?? [])
    .map((button) => `${formatTag(button)} ${button.label} | ${formatTarget(button)}`)
    .join('\n');
}
