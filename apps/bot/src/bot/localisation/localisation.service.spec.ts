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

    const text = i18n.t('en', 'welcome-promo-text', {
      kind: 'percentage',
      value: 10,
      code: 'WELLCOME_10',
      hasEnd: 'false',
      endsAt: '',
    });

    expect(text).toContain('<code>WELLCOME_10</code>');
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
        'setup-prompt-text',
        'setup-prompt-pay-first-text',
        'main-never-paid-text',
        ...PAY_FIRST_REMINDER_TEXTS,
        ...SETUP_HELP_TEXTS,
        ...DATED_LIFECYCLE_TEXTS,
        ...EMAILED_LIFECYCLE_MESSAGES.map((key) => `${key}-email-subject`),
      ].map((key) => [locale, key]),
    ),
  )('leaves the brand name out of the %s %s text, which brand bots share', (locale, key) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const text = i18n.t(locale, key, { formattedDate: '07.09.2026, 12:30', username: 'Ann' });

    expect(text).not.toBe(`{${key}}`);
    expect(text).not.toMatch(/jungle/i);
  });

  it.each(
    LOCALES,
  )('greets a %s pay-first newcomer by name without promising free days', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const text = i18n.t(locale, 'setup-prompt-pay-first-text', { username: 'Ann' });

    expect(text).toContain('<b>Ann</b>');
    expect(text).not.toMatch(/бесплат|пробн|free|trial|\d+\s*(дн|day)/i);
  });

  it.each(
    LOCALES,
  )('greets a %s expired account that never paid by name, as one that never had a subscription', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const text = i18n.t(locale, 'main-never-paid-text', { username: 'Ann' });

    expect(text).toContain('<b>Ann</b>');
    expect(text).not.toMatch(/закончил|истек|expired|бесплат|пробн|free|trial/i);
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
    LOCALES,
  )('sends a %s expired account that never paid to the Pay button below it', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const payLabel = i18n
      .t(locale, 'pay-button-label')
      .replace(/[^\p{L}\s]/gu, '')
      .trim();

    expect(i18n.t(locale, 'main-never-paid-text', { username: 'Ann' })).toContain(
      `<b>${payLabel}</b>`,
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
