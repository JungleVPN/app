import type { BotContext } from '@bot/bot.types';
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
  const t = vi.fn().mockReturnValue('PROMO BLOCK');
  const ctx = {
    from: { id: 777_000, language_code: 'en' },
    session: { lang: undefined },
    t,
  } as unknown as BotContext;
  const service = new WelcomePromoService({ getWelcomePromo } as unknown as PaymentsService);
  return { service, ctx, getWelcomePromo, t };
}

describe('WelcomePromoService.textFor', () => {
  it('describes the discount with its percent and code', async () => {
    const { service, ctx, t } = setup();

    await expect(service.textFor(ctx)).resolves.toBe('PROMO BLOCK');
    expect(t).toHaveBeenCalledWith(
      'welcome-promo-text',
      expect.objectContaining({
        kind: 'percentage',
        value: 10,
        code: 'WELLCOME_10',
        hasEnd: 'false',
      }),
    );
  });

  it('mentions when the promo ends', async () => {
    const { service, ctx, t } = setup({ promo: { ...PROMO, endsAt: '2026-12-31T00:00:00.000Z' } });

    await service.textFor(ctx);

    expect(t).toHaveBeenCalledWith(
      'welcome-promo-text',
      expect.objectContaining({ hasEnd: 'true', endsAt: expect.stringContaining('2026') }),
    );
  });

  it('adds nothing when there is no welcome promo', async () => {
    const { service, ctx, t } = setup({ promo: null });

    await expect(service.textFor(ctx)).resolves.toBe('');
    expect(t).not.toHaveBeenCalled();
  });

  it('describes a promo that adds subscription days by its days', async () => {
    const { service, ctx, t } = setup({
      promo: { ...PROMO, effect: { type: 'bonus_months', days: 5 } },
    });

    await expect(service.textFor(ctx)).resolves.toBe('PROMO BLOCK');
    expect(t).toHaveBeenCalledWith(
      'welcome-promo-text',
      expect.objectContaining({ kind: 'bonus_months', value: 5 }),
    );
  });

  it('adds nothing for a fixed-amount promo, which has no short wording', async () => {
    const { service, ctx } = setup({
      promo: { ...PROMO, effect: { type: 'fixed_amount', amount: 100, currency: 'RUB' } },
    });

    await expect(service.textFor(ctx)).resolves.toBe('');
  });

  it('adds nothing, instead of failing the start message, when payments is unreachable', async () => {
    const { service, ctx } = setup({ failure: new Error('socket hang up') });

    await expect(service.textFor(ctx)).resolves.toBe('');
  });

  it('passes the user id so users who already paid are left out', async () => {
    const { service, ctx, getWelcomePromo } = setup();

    await service.textFor(ctx, 1000);

    expect(getWelcomePromo).toHaveBeenCalledWith({ userId: 1000 });
  });
});
