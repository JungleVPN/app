import type { PaymentsService } from '@payments/payments.service';
import type { PublicPromoDto } from '@workspace/types';
import { describe, expect, it, vi } from 'vitest';
import { WelcomePromoService } from './welcome-promo.service';

const PROMO: PublicPromoDto = {
  code: 'WELLCOME_10',
  effect: { type: 'percentage', percent: 10 },
  eligibility: 'new',
  duration: 'first_payment',
  durationMonths: null,
  endsAt: null,
  perUserLimit: 1,
  planPeriods: null,
};

function setup({
  promo = PROMO as PublicPromoDto | null,
  failure = undefined as Error | undefined,
} = {}) {
  const getWelcomePromo = failure
    ? vi.fn().mockRejectedValue(failure)
    : vi.fn().mockResolvedValue(promo);
  const service = new WelcomePromoService({ getWelcomePromo } as unknown as PaymentsService);
  return { service, getWelcomePromo };
}

describe('WelcomePromoService.promoFor', () => {
  it('offers the discount with its percent and code', async () => {
    const { service } = setup();

    await expect(service.promoFor()).resolves.toEqual({
      kind: 'percentage',
      value: 10,
      code: 'WELLCOME_10',
      endsAt: null,
    });
  });

  it('carries the date the promo ends', async () => {
    const { service } = setup({ promo: { ...PROMO, endsAt: '2026-12-31T00:00:00.000Z' } });

    await expect(service.promoFor()).resolves.toEqual(
      expect.objectContaining({ endsAt: new Date('2026-12-31T00:00:00.000Z') }),
    );
  });

  it('offers nothing when there is no welcome promo', async () => {
    const { service } = setup({ promo: null });

    await expect(service.promoFor()).resolves.toBeNull();
  });

  it('offers a promo that adds subscription days by its days', async () => {
    const { service } = setup({
      promo: { ...PROMO, effect: { type: 'bonus_months', days: 5 } },
    });

    await expect(service.promoFor()).resolves.toEqual(
      expect.objectContaining({ kind: 'bonus_months', value: 5 }),
    );
  });

  it('offers nothing for a fixed-amount promo, which has no short wording', async () => {
    const { service } = setup({
      promo: { ...PROMO, effect: { type: 'fixed_amount', amount: 100, currency: 'RUB' } },
    });

    await expect(service.promoFor()).resolves.toBeNull();
  });

  it('offers nothing, instead of failing the start message, when payments is unreachable', async () => {
    const { service } = setup({ failure: new Error('socket hang up') });

    await expect(service.promoFor()).resolves.toBeNull();
  });

  it('passes the user id so users who already paid are left out', async () => {
    const { service, getWelcomePromo } = setup();

    await service.promoFor({ userId: 1000 });

    expect(getWelcomePromo).toHaveBeenCalledWith({ userId: 1000 });
  });
});
