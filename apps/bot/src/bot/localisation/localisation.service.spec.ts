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

  it.each(['en', 'ru'])('renders the %s not-connected promo line with the given code and reward', (locale) => {
    const { i18n } = new LocalisationService({} as RemnaService);

    const percentage = i18n.t(locale, 'user-not-connected-promo-line', {
      kind: 'percentage',
      value: 15,
      code: 'WELCOME_15',
    });
    const bonus = i18n.t(locale, 'user-not-connected-promo-line', {
      kind: 'bonus_months',
      value: 7,
      code: 'WELCOME_DAYS',
    });

    expect(percentage).toContain('<code>WELCOME_15</code>');
    expect(percentage).toContain('15');
    expect(bonus).toContain('<code>WELCOME_DAYS</code>');
    expect(bonus).toContain('7');
  });
});
