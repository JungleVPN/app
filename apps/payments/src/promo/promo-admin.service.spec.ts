import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Promo } from '@workspace/database';
import type { CreatePromoDto } from '@workspace/types';
import { describe, expect, it, vi } from 'vitest';
import { PromoAdminService } from './promo-admin.service';

const makeDto = (overrides: Partial<CreatePromoDto> = {}): CreatePromoDto => ({
  code: 'spring 20',
  effect: { type: 'percentage', percent: 20 },
  duration: 'forever',
  durationMonths: null,
  planPeriods: null,
  startsAt: null,
  endsAt: null,
  maxRedemptions: null,
  perUserLimit: 1,
  eligibility: 'all',
  scope: 'global',
  featured: false,
  metadata: null,
  active: true,
  ...overrides,
});

const makePromo = (overrides: Partial<Promo> = {}): Promo => ({
  code: 'SPRING20',
  effect: { type: 'percentage', percent: 20 },
  duration: 'forever',
  durationMonths: null,
  planPeriods: null,
  startsAt: null,
  endsAt: null,
  maxRedemptions: null,
  perUserLimit: 1,
  eligibility: 'all',
  scope: 'global',
  featured: false,
  metadata: null,
  active: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
  ...overrides,
});

function setup(
  opts: {
    existing?: Promo | null;
    promos?: Promo[];
    counts?: Record<string, number>;
    users?: Record<string, number>;
  } = {},
) {
  const promoRepo = {
    find: vi.fn().mockResolvedValue(opts.promos ?? []),
    findOneBy: vi.fn().mockResolvedValue(opts.existing ?? null),
    create: vi.fn((value: Partial<Promo>) => value),
    save: vi.fn((value: Promo) =>
      Promise.resolve({ ...makePromo(), ...value }),
    ),
  };
  const rawRows = () =>
    Object.keys(opts.counts ?? {}).map((code) => ({
      code,
      redemptions: String(opts.counts?.[code]),
      users: String(opts.users?.[code] ?? opts.counts?.[code]),
    }));
  const queryBuilder = {
    select: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    groupBy: vi.fn().mockReturnThis(),
    getRawMany: vi.fn(() => Promise.resolve(rawRows())),
  };
  const redemptionRepo = {
    countBy: vi.fn(({ promoCode }: { promoCode: string }) =>
      Promise.resolve(opts.counts?.[promoCode] ?? 0),
    ),
    createQueryBuilder: vi.fn(() => queryBuilder),
  };
  const service = new PromoAdminService(promoRepo as never, redemptionRepo as never);
  return { service, promoRepo };
}

describe('PromoAdminService.list', () => {
  it('returns every promo, newest first, with its redemption count and ISO dates', async () => {
    const { service, promoRepo } = setup({
      promos: [makePromo({ endsAt: new Date('2026-12-31T00:00:00Z') })],
      counts: { SPRING20: 3 },
      users: { SPRING20: 2 },
    });

    const [promo] = await service.list();

    expect(promoRepo.find).toHaveBeenCalledWith({ order: { createdAt: 'DESC' } });
    expect(promo).toMatchObject({
      code: 'SPRING20',
      redemptionCount: 3,
      userCount: 2,
      endsAt: '2026-12-31T00:00:00.000Z',
      startsAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });
});

describe('PromoAdminService.create', () => {
  it('stores the normalized code and the configured fields', async () => {
    const { service, promoRepo } = setup();

    const created = await service.create(
      makeDto({ startsAt: '2026-03-01T00:00:00Z', planPeriods: [30, 90], metadata: { type: 'welcome' } }),
    );

    expect(promoRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'SPRING20',
        startsAt: new Date('2026-03-01T00:00:00Z'),
        planPeriods: [30, 90],
        metadata: { type: 'welcome' },
      }),
    );
    expect(created.code).toBe('SPRING20');
  });

  it('refuses a code that already exists', async () => {
    const { service } = setup({ existing: makePromo() });
    await expect(service.create(makeDto({ code: 'spring20' }))).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it.each([
    ['an empty code', { code: '  ' }],
    ['a zero-day bonus', { effect: { type: 'bonus_months' as const, days: 0 } }],
    ['a percentage above 100', { effect: { type: 'percentage' as const, percent: 101 } }],
    ['a percentage of zero', { effect: { type: 'percentage' as const, percent: 0 } }],
    ['a fixed amount without currency', { effect: { type: 'fixed_amount' as const, amount: 5, currency: '' } }],
    ['multiple_months without a month count', { duration: 'multiple_months' as const }],
    ['an empty plan list', { planPeriods: [] }],
    ['an end before the start', { startsAt: '2026-05-01T00:00:00Z', endsAt: '2026-04-01T00:00:00Z' }],
    ['an invalid date', { startsAt: 'not-a-date' }],
    ['a zero per-user limit', { perUserLimit: 0 }],
    ['a zero redemption cap', { maxRedemptions: 0 }],
    ['an unknown eligibility', { eligibility: 'vip' as never }],
  ])('rejects %s', async (_label, overrides) => {
    const { service, promoRepo } = setup();
    await expect(service.create(makeDto(overrides))).rejects.toBeInstanceOf(BadRequestException);
    expect(promoRepo.save).not.toHaveBeenCalled();
  });

  it('clears durationMonths unless the duration is multiple_months', async () => {
    const { service, promoRepo } = setup();
    await service.create(makeDto({ duration: 'first_payment', durationMonths: 6 }));
    expect(promoRepo.save).toHaveBeenCalledWith(expect.objectContaining({ durationMonths: null }));
  });
});

describe('PromoAdminService.update', () => {
  it('changes only the given fields', async () => {
    const { service, promoRepo } = setup({ existing: makePromo({ perUserLimit: 2 }) });

    await service.update('spring20', { active: false });

    expect(promoRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'SPRING20', active: false, perUserLimit: 2 }),
    );
  });

  it('reports an unknown code', async () => {
    const { service } = setup();
    await expect(service.update('NOPE', { active: false })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('validates the merged promo', async () => {
    const { service } = setup({ existing: makePromo({ startsAt: new Date('2026-05-01T00:00:00Z') }) });
    await expect(
      service.update('SPRING20', { endsAt: '2026-04-01T00:00:00Z' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  describe('once the promo has been redeemed', () => {
    const redeemed = () =>
      setup({ existing: makePromo(), counts: { SPRING20: 1 } });

    it('refuses to change the effect', async () => {
      const { service, promoRepo } = redeemed();
      await expect(
        service.update('SPRING20', { effect: { type: 'percentage', percent: 50 } }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(promoRepo.save).not.toHaveBeenCalled();
    });

    it('accepts the unchanged effect alongside other edits', async () => {
      const { service, promoRepo } = redeemed();
      await service.update('SPRING20', {
        effect: { type: 'percentage', percent: 20 },
        perUserLimit: 3,
      });
      expect(promoRepo.save).toHaveBeenCalledWith(expect.objectContaining({ perUserLimit: 3 }));
    });

    it('still lets the other fields change', async () => {
      const { service } = redeemed();
      await expect(service.update('SPRING20', { featured: true })).resolves.toMatchObject({
        featured: true,
      });
    });
  });

  it('changes the effect of a promo nobody has redeemed', async () => {
    const { service, promoRepo } = setup({ existing: makePromo() });
    await service.update('SPRING20', { effect: { type: 'percentage', percent: 50 } });
    expect(promoRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ effect: { type: 'percentage', percent: 50 } }),
    );
  });
});
