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
});
