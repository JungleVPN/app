import type { RemnaService } from '@remna/remna.service';
import { describe, expect, it } from 'vitest';
import { LocalisationService } from './localisation.service';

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
    ['en', 'ru'].flatMap((locale) =>
      [
        'trial-ends-48h-text',
        'trial-ends-24h-text',
        'access-paused-text',
        'winback-1d-text',
        'winback-3d-text',
        'winback-7d-text',
        'expires-in-48-hours-subscription-text',
        'expires-in-24-hours-subscription-text',
        'expired-subscription-text',
        'expired-24-hours-ago-subscription-text',
        'expired-48-hours-ago-subscription-text',
        'no-active-method-text',
      ].map((key) => [locale, key]),
    ),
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
      [
        'trial-ends-48h',
        'trial-ends-24h',
        'access-paused',
        'winback-1d',
        'winback-3d',
        'winback-7d',
      ].map((key) => [locale, `${key}-email-subject`]),
    ),
  )('has a plain-text %s email subject %s', (locale, key) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const subject = i18n.t(locale, key);

    expect(subject).not.toBe(key);
    expect(subject.trim()).not.toBe('');
    expect(subject).not.toMatch(/[<>{}\n]/);
  });
});
