import type { AdminPromoDto } from '@workspace/types';
import { describe, expect, it } from 'vitest';
import { emptyPromoForm, promoToForm, formToPromoPayload } from '../promoFormMapping';

const promo: AdminPromoDto = {
  code: 'SPRING20',
  effect: { type: 'percentage', percent: 20 },
  duration: 'multiple_months',
  durationMonths: 3,
  planPeriods: [30, 90],
  startsAt: '2026-03-01T10:00:00.000Z',
  endsAt: null,
  maxRedemptions: 100,
  perUserLimit: 2,
  eligibility: 'new',
  scope: 'global',
  featured: true,
  metadata: { type: 'welcome', weight: 5 },
  active: true,
  redemptionCount: 4,
  userCount: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

describe('promo form mapping', () => {
  it('round-trips a promo through the form unchanged', () => {
    const { code, ...rest } = promo;
    const result = formToPromoPayload(promoToForm(promo));

    expect(result).toEqual({
      ok: true,
      value: {
        code,
        effect: rest.effect,
        duration: rest.duration,
        durationMonths: 3,
        planPeriods: [30, 90],
        startsAt: '2026-03-01T10:00:00.000Z',
        endsAt: null,
        maxRedemptions: 100,
        perUserLimit: 2,
        eligibility: 'new',
        scope: 'global',
        featured: true,
        metadata: { type: 'welcome', weight: 5 },
        active: true,
      },
    });
  });

  it('turns a blank new form into unrestricted defaults once a code and value are given', () => {
    const result = formToPromoPayload({
      ...emptyPromoForm,
      code: 'hello',
      effectValue: '15',
    });

    expect(result).toMatchObject({
      ok: true,
      value: {
        code: 'hello',
        effect: { type: 'percentage', percent: 15 },
        planPeriods: null,
        startsAt: null,
        endsAt: null,
        maxRedemptions: null,
        metadata: null,
        perUserLimit: 1,
        active: true,
      },
    });
  });

  it('builds fixed-amount and bonus effects', () => {
    const fixed = formToPromoPayload({
      ...emptyPromoForm, code: 'A', effectType: 'fixed_amount', effectValue: '5.5', currency: 'usd',
    });
    const bonus = formToPromoPayload({
      ...emptyPromoForm, code: 'A', effectType: 'bonus_months', effectValue: '7',
    });

    expect(fixed).toMatchObject({ value: { effect: { type: 'fixed_amount', amount: 5.5, currency: 'USD' } } });
    expect(bonus).toMatchObject({ value: { effect: { type: 'bonus_months', days: 7 } } });
  });

  it('reports the fields that are missing or not numbers', () => {
    const result = formToPromoPayload({
      ...emptyPromoForm,
      code: ' ',
      effectValue: 'abc',
      perUserLimit: '',
      maxRedemptions: 'x',
      planPeriods: '30, nope',
    });

    expect(result).toEqual({
      ok: false,
      errors: expect.objectContaining({
        code: expect.any(String),
        effectValue: expect.any(String),
        perUserLimit: expect.any(String),
        maxRedemptions: expect.any(String),
        planPeriods: expect.any(String),
      }),
    });
  });

  it('drops metadata rows without a key and stores empty values as null', () => {
    const result = formToPromoPayload({
      ...emptyPromoForm,
      code: 'A',
      effectValue: '10',
      metadata: [
        { key: 'type', value: 'welcome' },
        { key: ' ', value: 'ignored' },
        { key: 'note', value: '' },
      ],
    });

    expect(result).toMatchObject({ value: { metadata: { type: 'welcome', note: null } } });
  });
});
