import type { PublicPromoDto } from '@workspace/types';
import { describe, expect, it, vi } from 'vitest';
import { PromoController } from './promo.controller';
import type { PromoAdminService } from './promo-admin.service';
import type { PromoService } from './promo.service';

const GLOBAL_ORIGIN = 'https://jungle-vpn.com';
const RU_ORIGIN = 'https://ru-web.jungle-vpn.com';

const PROMO: PublicPromoDto = {
  code: 'SPRING20',
  effect: { type: 'bonus_months', days: 7 },
  eligibility: 'new',
  duration: 'forever',
  durationMonths: null,
  endsAt: null,
  perUserLimit: 1,
  planPeriods: null,
};

function setup(promos: PublicPromoDto[]) {
  const promoService = { listAvailable: vi.fn().mockResolvedValue(promos) };
  return {
    controller: new PromoController(
      promoService as unknown as PromoService,
      {} as PromoAdminService,
    ),
    promoService,
  };
}

describe('PromoController.list', () => {
  it('lists the promos of the storefront the request comes from', async () => {
    const { controller, promoService } = setup([PROMO]);

    await expect(controller.list(undefined, GLOBAL_ORIGIN)).resolves.toEqual({ promos: [PROMO] });
    expect(promoService.listAvailable).toHaveBeenCalledWith({ scope: 'global' });

    await controller.list(undefined, RU_ORIGIN);
    expect(promoService.listAvailable).toHaveBeenLastCalledWith({ scope: 'ru' });
  });

  it('passes the featured query param through as a boolean', async () => {
    const { controller, promoService } = setup([]);

    await controller.list('true', GLOBAL_ORIGIN);
    expect(promoService.listAvailable).toHaveBeenLastCalledWith({
      scope: 'global',
      featured: true,
    });

    await controller.list('false', GLOBAL_ORIGIN);
    expect(promoService.listAvailable).toHaveBeenLastCalledWith({
      scope: 'global',
      featured: false,
    });
  });

  it('ignores a featured value that is not a boolean', async () => {
    const { controller, promoService } = setup([]);

    await controller.list('yes', GLOBAL_ORIGIN);
    expect(promoService.listAvailable).toHaveBeenLastCalledWith({ scope: 'global' });

    await controller.list('toString', GLOBAL_ORIGIN);
    expect(promoService.listAvailable.mock.lastCall).toStrictEqual([{ scope: 'global' }]);
  });

  it('answers with an empty list when the storefront has no promos', async () => {
    const { controller } = setup([]);
    await expect(controller.list(undefined, GLOBAL_ORIGIN)).resolves.toEqual({ promos: [] });
  });
});

describe('PromoController.welcome', () => {
  const WELCOME: PublicPromoDto = {
    ...PROMO,
    code: 'WELLCOME_10',
    effect: { type: 'percentage', percent: 10 },
  };

  function setupWelcome(promo: PublicPromoDto | null) {
    const promoService = { findWelcomePromo: vi.fn().mockResolvedValue(promo) };
    return {
      controller: new PromoController(
      promoService as unknown as PromoService,
      {} as PromoAdminService,
    ),
      promoService,
    };
  }

  it('answers with the welcome promo for the user', async () => {
    const { controller, promoService } = setupWelcome(WELCOME);

    await expect(controller.welcome('1000')).resolves.toEqual({ promo: WELCOME });
    expect(promoService.findWelcomePromo).toHaveBeenCalledWith({ userId: 1000 });
  });

  it('works for an anonymous visitor without a user id', async () => {
    const { controller, promoService } = setupWelcome(WELCOME);

    await controller.welcome(undefined);
    expect(promoService.findWelcomePromo.mock.lastCall).toStrictEqual([{}]);
  });

  it('answers with no promo when none is on offer', async () => {
    const { controller } = setupWelcome(null);
    await expect(controller.welcome(undefined)).resolves.toEqual({ promo: null });
  });

  it('rejects a user id that is not a number', async () => {
    const { controller } = setupWelcome(WELCOME);
    await expect(controller.welcome('abc')).rejects.toThrow();
  });
});

describe('PromoController admin endpoints', () => {
  it('delegates list, create and update to the admin service', async () => {
    const promoAdminService = {
      list: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ code: 'A' }),
      update: vi.fn().mockResolvedValue({ code: 'A' }),
    };
    const controller = new PromoController({} as PromoService, promoAdminService as never);

    await controller.listAll();
    await controller.create({ code: 'A' } as never);
    await controller.update('A', { active: false });

    expect(promoAdminService.list).toHaveBeenCalled();
    expect(promoAdminService.create).toHaveBeenCalledWith({ code: 'A' });
    expect(promoAdminService.update).toHaveBeenCalledWith('A', { active: false });
  });

  it('protects every admin route with the client and admin-role guards', () => {
    const guardsOf = (method: keyof PromoController) =>
      (Reflect.getMetadata('__guards__', PromoController.prototype[method]) as { name: string }[]).map(
        (guard) => guard.name,
      );

    for (const method of ['listAll', 'create', 'update'] as const) {
      expect(guardsOf(method)).toEqual(['ClientUserGuard', 'AdminRoleGuard']);
    }
  });
});
