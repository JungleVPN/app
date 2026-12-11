import { BroadcastButton } from '@workspace/types';
import { describe, expect, it } from 'vitest';
import {
  formatBroadcastButtons,
  parseBroadcastButtons,
  resolveButtons,
  toInlineKeyboard,
} from './broadcast-buttons';

const parsed = (text: string) => {
  const result = parseBroadcastButtons(text);
  if (!result.ok) throw new Error(`expected success, got: ${result.error}`);
  return result;
};

const failure = (text: string) => {
  const result = parseBroadcastButtons(text);
  if (result.ok) throw new Error('expected failure');
  return result.error;
};

describe('parseBroadcastButtons', () => {
  it('leaves a message without button lines untouched and keeps stored buttons', () => {
    expect(parsed('Hello\nworld')).toEqual({
      ok: true,
      text: 'Hello\nworld',
      buttons: { mode: 'keep' },
    });
  });

  it('turns trailing [button] lines into buttons and strips them from the text', () => {
    const result = parsed(
      [
        'Big news',
        'Details below',
        '[button] Get the deal | https://thejungle.pro/pricing',
        '[button] Open app | webapp:https://app.thejungle.pro',
        '[button] Invite friends | query:',
      ].join('\n'),
    );

    expect(result).toEqual({
      ok: true,
      text: 'Big news\nDetails below',
      buttons: {
        mode: 'set',
        buttons: [
          { kind: 'url', label: 'Get the deal', url: 'https://thejungle.pro/pricing' },
          { kind: 'webapp', label: 'Open app', url: 'https://app.thejungle.pro' },
          { kind: 'query', label: 'Invite friends', query: '' },
        ],
      },
    });
  });

  it('reads the colour of a button', () => {
    const result = parsed(
      [
        'Hi',
        '[button:blue] A | https://a.com',
        '[button:green] B | webapp:https://b.com',
        '[button:red] C | query:',
        '[button] D | https://d.com',
      ].join('\n'),
    );

    expect(result.buttons).toEqual({
      mode: 'set',
      buttons: [
        { kind: 'url', label: 'A', url: 'https://a.com', style: 'primary' },
        { kind: 'webapp', label: 'B', url: 'https://b.com', style: 'success' },
        { kind: 'query', label: 'C', query: '', style: 'danger' },
        { kind: 'url', label: 'D', url: 'https://d.com' },
      ],
    });
  });

  it('carries the query text of an invite button', () => {
    const result = parsed('Hi\n[button] Share | query:vpn');

    expect(result.buttons).toEqual({
      mode: 'set',
      buttons: [{ kind: 'query', label: 'Share', query: 'vpn' }],
    });
  });

  it('accepts a t.me Mini App direct link as a plain link button', () => {
    const result = parsed('Hi\n[button] Open | https://t.me/JungleVPN_bot/app');

    expect(result.buttons).toEqual({
      mode: 'set',
      buttons: [{ kind: 'url', label: 'Open', url: 'https://t.me/JungleVPN_bot/app' }],
    });
  });

  it('keeps pipes that belong to the target', () => {
    const result = parsed('Hi\n[button] Go | https://a.com/?x=1|2');

    expect(result.buttons).toEqual({
      mode: 'set',
      buttons: [{ kind: 'url', label: 'Go', url: 'https://a.com/?x=1|2' }],
    });
  });

  it('ignores trailing blank lines after the buttons', () => {
    const result = parsed('Hi\n[button] Go | https://a.com\n\n');

    expect(result.text).toBe('Hi');
  });

  it('clears stored buttons with [buttons] none', () => {
    expect(parsed('Hi\n[buttons] none')).toEqual({
      ok: true,
      text: 'Hi',
      buttons: { mode: 'clear' },
    });
  });

  it.each([
    ['a label that is too long', `Hi\n[button] ${'x'.repeat(65)} | https://a.com`],
    ['an empty label', 'Hi\n[button]  | https://a.com'],
    ['a missing target', 'Hi\n[button] Go'],
    ['an http link', 'Hi\n[button] Go | http://a.com'],
    ['a malformed link', 'Hi\n[button] Go | https://'],
    ['a web app pointing at a t.me link', 'Hi\n[button] Go | webapp:https://t.me/bot/app'],
    ['a non-https web app', 'Hi\n[button] Go | webapp:http://a.com'],
    ['an unknown target', 'Hi\n[button] Go | somewhere'],
    ['an unknown colour', 'Hi\n[button:purple] Go | https://a.com'],
    ['the removed referral target', 'Hi\n[button] Go | referral'],
    ['too many buttons', `Hi\n${'[button] Go | https://a.com\n'.repeat(9)}`],
    ['a button line followed by text', 'Hi\n[button] Go | https://a.com\nmore text'],
    ['mixing clear with buttons', 'Hi\n[buttons] none\n[button] Go | https://a.com'],
  ])('rejects %s', (_name, text) => {
    expect(failure(text)).not.toBe('');
  });
});

describe('toInlineKeyboard', () => {
  const buttons: BroadcastButton[] = [
    { kind: 'url', label: 'Deal', url: 'https://a.com' },
    { kind: 'webapp', label: 'App', url: 'https://app.a.com' },
    { kind: 'query', label: 'Invite', query: 'vpn' },
  ];

  it('passes the colour of a button to Telegram', () => {
    const keyboard = toInlineKeyboard([
      { kind: 'url', label: 'Deal', url: 'https://a.com', style: 'success' },
      { kind: 'query', label: 'Invite', query: '', style: 'danger' },
    ]);

    expect(keyboard?.inline_keyboard).toEqual([
      [{ text: 'Deal', url: 'https://a.com', style: 'success' }],
      [{ text: 'Invite', switch_inline_query: '', style: 'danger' }],
    ]);
  });

  it('returns nothing when there are no buttons', () => {
    expect(toInlineKeyboard([])).toBeUndefined();
  });

  it('puts each button on its own row', () => {
    const keyboard = toInlineKeyboard(buttons);

    expect(keyboard?.inline_keyboard).toEqual([
      [{ text: 'Deal', url: 'https://a.com' }],
      [{ text: 'App', web_app: { url: 'https://app.a.com' } }],
      [{ text: 'Invite', switch_inline_query: 'vpn' }],
    ]);
  });
});

describe('resolveButtons', () => {
  const stored: BroadcastButton[] = [{ kind: 'url', label: 'Old', url: 'https://old.com' }];
  const next: BroadcastButton[] = [{ kind: 'query', label: 'New', query: '' }];

  it('keeps the stored buttons when the edit does not mention buttons', () => {
    expect(resolveButtons({ mode: 'keep' }, stored)).toEqual(stored);
  });

  it('has no buttons when nothing is stored and the edit does not mention buttons', () => {
    expect(resolveButtons({ mode: 'keep' }, null)).toEqual([]);
  });

  it('removes buttons when the edit clears them', () => {
    expect(resolveButtons({ mode: 'clear' }, stored)).toEqual([]);
  });

  it('replaces the stored buttons when the edit sets new ones', () => {
    expect(resolveButtons({ mode: 'set', buttons: next }, stored)).toEqual(next);
  });
});

describe('formatBroadcastButtons', () => {
  it('writes buttons in the syntax the parser reads', () => {
    const buttons: BroadcastButton[] = [
      { kind: 'url', label: 'Deal', url: 'https://a.com/?x=1&y=2' },
      { kind: 'webapp', label: 'App', url: 'https://app.a.com' },
      { kind: 'query', label: 'Invite', query: '', style: 'primary' },
      { kind: 'url', label: 'Red', url: 'https://r.com', style: 'danger' },
    ];

    const result = parsed(`Hi\n${formatBroadcastButtons(buttons)}`);

    expect(result.buttons).toEqual({ mode: 'set', buttons });
  });

  it('is empty when there are no buttons', () => {
    expect(formatBroadcastButtons(null)).toBe('');
  });
});
