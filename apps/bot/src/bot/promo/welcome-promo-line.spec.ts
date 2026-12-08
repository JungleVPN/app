import { describe, expect, it, vi } from 'vitest';
import { withWelcomePromoLine } from './welcome-promo-line';

const translate = vi.fn((key: string, vars?: Record<string, unknown>) =>
  vars ? `${key}:${vars.code}:${vars.kind}:${vars.value}` : key,
);

describe('withWelcomePromoLine', () => {
  it('appends the promo line after a blank line', () => {
    const text = withWelcomePromoLine({
      text: 'BODY',
      promo: { code: 'HELLO_15', kind: 'percentage', value: 15, endsAt: null },
      translate,
    });

    expect(text).toBe('BODY\n\nwelcome-promo-line:HELLO_15:percentage:15');
  });

  it('leaves the text alone without a promo', () => {
    expect(withWelcomePromoLine({ text: 'BODY', promo: null, translate })).toBe('BODY');
  });
});
