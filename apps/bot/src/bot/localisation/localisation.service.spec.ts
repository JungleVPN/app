import type { RemnaService } from '@remna/remna.service';
import { describe, expect, it } from 'vitest';
import { LocalisationService } from './localisation.service';

const EMAILED_LIFECYCLE_MESSAGES = [
  'trial-ends-48h',
  'trial-ends-24h',
  'trial-ends-24h-connect-first',
  'access-paused',
  'winback-1d',
  'winback-3d',
];

const DATED_LIFECYCLE_TEXTS = [
  'first-connect-text',
  'trial-ends-48h-text',
  'trial-ends-24h-text',
  'trial-ends-24h-connect-first-text',
  'access-paused-text',
  'winback-1d-text',
  'winback-3d-text',
  'expired-subscription-text',
  'expired-24-hours-ago-subscription-text',
  'no-active-method-text',
];

const SETUP_HELP_TEXTS = ['user-not-connected-1h', 'user-not-connected-24h'];

const PAY_FIRST_REMINDER_TEXTS = ['pay-first-1h-text', 'pay-first-24h-text'];

const LOCALES = ['en', 'ru'];

describe('LocalisationService', () => {
  it('renders placeholders without invisible isolation marks, so a copied promo code stays clean', () => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const text = i18n.t('en', 'start-promo-text', {
      kind: 'percentage',
      value: 10,
      code: 'WELLCOME_10',
    });

    expect(text).toContain('text="WELLCOME_10"');
    expect(text).not.toMatch(/[⁦-⁩]/);
  });

  it.each([
    'en',
    'ru',
  ])('renders the %s not-connected promo line with the given code and reward', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const percentage = i18n.t(locale, 'welcome-promo-line', {
      kind: 'percentage',
      value: 15,
      code: 'WELCOME_15',
    });
    const bonus = i18n.t(locale, 'welcome-promo-line', {
      kind: 'bonus_months',
      value: 7,
      code: 'WELCOME_DAYS',
    });

    expect(percentage).toContain('<code>WELCOME_15</code>');
    expect(percentage).toContain('15');
    expect(bonus).toContain('<code>WELCOME_DAYS</code>');
    expect(bonus).toContain('7');
  });

  it.each(
    ['en', 'ru'].flatMap((locale) => [...DATED_LIFECYCLE_TEXTS].map((key) => [locale, key])),
  )('names the deadline in the %s %s lifecycle message', (locale, key) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const text = i18n.t(locale, key, { formattedDate: '07.09.2026, 12:30' });

    expect(text).toContain('<blockquote>07.09.2026, 12:30</blockquote>');
  });

  it.each(['en', 'ru'])('renders the %s promo end date line', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    expect(i18n.t(locale, 'promo-ends-line', { endsAt: '14.09.2026' })).toContain(
      '<b>14.09.2026</b>',
    );
  });

  it.each(
    ['en', 'ru'].flatMap((locale) =>
      [...EMAILED_LIFECYCLE_MESSAGES].map((key) => [locale, `${key}-email-subject`]),
    ),
  )('has a plain-text %s email subject %s', (locale, key) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const subject = i18n.t(locale, key);

    expect(subject).not.toBe(key);
    expect(subject.trim()).not.toBe('');
    expect(subject).not.toMatch(/[<>{}\n]/);
  });

  it.each(
    LOCALES.flatMap((locale) =>
      [
        'start-promo-text',
        ...PAY_FIRST_REMINDER_TEXTS,
        ...SETUP_HELP_TEXTS,
        ...DATED_LIFECYCLE_TEXTS,
        ...EMAILED_LIFECYCLE_MESSAGES.map((key) => `${key}-email-subject`),
      ].map((key) => [locale, key]),
    ),
  )('leaves the brand name out of the %s %s text, which brand bots share', (locale, key) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const text = i18n.t(locale, key, {
      formattedDate: '07.09.2026, 12:30',
      username: 'Ann',
      kind: 'percentage',
      value: 10,
      code: 'WELCOME_10',
    });

    expect(text).not.toBe(`{${key}}`);
    expect(text).not.toMatch(/jungle/i);
  });

  it.each(
    LOCALES,
  )('greets every %s /start by name, promising neither free days nor an ended subscription', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const text = i18n.t(locale, 'start-text', { username: 'Ann' });

    expect(text).toContain('Ann');
    expect(text).not.toMatch(/бесплат|пробн|закончил|истек|free|trial|expired|\d+\s*(дн|day)/i);
  });

  it.each(
    LOCALES,
  )('shows the %s /start app icons as custom emoji, grouped as banks, messengers, chatbots and state services', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const text = i18n.t(locale, 'start-text', { username: 'Ann' });
    const iconsByLine = text
      .split('\n')
      .map((line) =>
        [...line.matchAll(/<tg-emoji emoji-id="(\d+)">[^<]+<\/tg-emoji>/g)].map((m) => m[1]),
      )
      .filter((ids) => ids.length > 0);

    expect(iconsByLine).toEqual([
      [
        '5434112216263576692',
        '5231008469875706287',
        '5281031958267176200',
        '5244711640343017057',
        '5460980277536919033',
      ],
      ['5281024850096301559', '5280735970595971856', '5285350148451344065', '5278611117130653414'],
      ['5454065032298009119', '5454292261837776725', '5456421831177175816', '5453898589430400486'],
      ['5280502771051667560'],
    ]);
  });

  it.each(
    LOCALES,
  )('puts a %s pill in the /start promo that copies the code and names it', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const text = i18n.t(locale, 'start-promo-text', {
      kind: 'percentage',
      value: 10,
      code: 'WELCOME_10',
    });

    expect(text).toMatch(
      /<tg-button style="primary" type="copy_text" text="WELCOME_10">[^<]*WELCOME_10<\/tg-button>/,
    );
  });

  it.each(LOCALES)('opens the %s /start message with a normal-text line naming the user', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    expect(i18n.t(locale, 'start-text', { username: 'Ann' })).toMatch(/^<p>[^<]*Ann<\/p>/);
  });

  it.each(
    LOCALES.flatMap((locale) => [
      [locale, 'percentage', 10, '10%'],
      [locale, 'bonus_months', 7, '+7'],
    ]),
  )('names the %s %s promo reward on /start', (locale, kind, value, shown) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    expect(i18n.t(locale, 'start-promo-text', { kind, value, code: 'WELCOME_10' })).toContain(
      shown,
    );
  });

  it.each(
    LOCALES.flatMap((locale) => PAY_FIRST_REMINDER_TEXTS.map((key) => [locale, key])),
  )('points the %s %s reminder at the Pay button, with no trial and no deadline', (locale, key) => {
    const { i18n } = new LocalisationService({} as RemnaService);
    const payLabel = i18n
      .t(locale, 'pay-button-label')
      .replace(/[^\p{L}\s]/gu, '')
      .trim();

    const text = i18n.t(locale, key, { formattedDate: '07.09.2026, 12:30' });

    expect(text).toContain(`<b>${payLabel}</b>`);
    expect(text).not.toContain('07.09.2026');
    expect(text).not.toMatch(
      /бесплат|пробн|истек|закончил|free|trial|expired|только сегодня|до конца|\d+\s*(час|hour)|until|ends|today/i,
    );
  });

  it.each(
    LOCALES.flatMap((locale) => SETUP_HELP_TEXTS.map((key) => [locale, key])),
  )('points the %s %s setup help at the Support button below it', (locale, key) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    expect(i18n.t(locale, key)).toContain(i18n.t(locale, 'support-button-label').trim());
  });

  it.each(
    LOCALES.flatMap((locale) =>
      [
        'winback-7d-text',
        'expires-in-48-hours-subscription-text',
        'expires-in-24-hours-subscription-text',
        'expired-48-hours-ago-subscription-text',
        'user-not-connected-24',
        'user-not-connected-48',
      ].map((key) => [locale, key]),
    ),
  )('no longer carries the retired %s %s text', (locale, key) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    expect(i18n.t(locale, key)).toBe(`{${key}}`);
  });
});
