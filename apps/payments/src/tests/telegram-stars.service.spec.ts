import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import type { AnalyticsClientService } from '@payments/analytics/analytics-client.service';
import type { Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { PlanService } from '../catalog/plan.service';
import type { PaymentStatusService } from '../payment-status/payment-status.service';
import { PromoInvalidError, type PromoService } from '../promo/promo.service';
import { TelegramStarsService } from '../providers/telegram-stars/telegram-stars.service';

vi.mock('@workspace/database', () => ({
  TelegramStarsPayment: class {},
  Plan: class {},
  YookassaPayment: class {},
  PaddlePayment: class {},
  WhopPayment: class {},
  StripePayment: class {},
  Promo: class {},
  PromoRedemption: class {},
}));

function makeService(promoResolve?: () => Promise<unknown>) {
  const created: any[] = [];
  const repo = {
    create: vi.fn((row: any) => row),
    save: vi.fn(async (row: any) => {
      created.push(row);
      return { ...row, id: 'rec-1' };
    }),
    findOneBy: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    count: vi.fn().mockResolvedValue(0),
  } as unknown as Repository<any>;

  const handleUserUpdates = vi.fn().mockResolvedValue({ success: true });
  const paymentStatusService = { handleUserUpdates } as unknown as PaymentStatusService;

  const paymentsUtils = {
    getAllowedPeriods: () => [1],
    getAllowedStarsAmounts: () => [500],
    getExtraDeviceStarsAmount: () => 250,
  } as any;

  const resolve = vi.fn(promoResolve ?? (async () => ({ type: 'bonus_months', months: 2 })));
  const promoService = { resolve } as unknown as PromoService;

  const analyticsClient = {
    track: vi.fn().mockResolvedValue(undefined),
  } as unknown as AnalyticsClientService;

  const getForCheckout = vi.fn().mockResolvedValue({ billingPeriod: 90, basePrice: 700 });
  const planService = { getForCheckout } as unknown as PlanService;

  const service = new TelegramStarsService(
    repo,
    paymentStatusService,
    paymentsUtils,
    promoService,
    analyticsClient,
    planService,
  );
  const createInvoiceLink = vi.fn().mockResolvedValue('https://t.me/inv');
  // Bypass onModuleInit (no real bot/token in tests).
  (service as any).bot = { api: { createInvoiceLink } };
  return { service, repo, handleUserUpdates, resolve, getForCheckout, createInvoiceLink };
}

const baseInvoiceDto = {
  userId: 1000,
  telegramId: 42,
  planId: 'plan-90',
  title: 'Sub',
  description: 'desc',
} as const;

describe('TelegramStarsService.createInvoice (plan)', () => {
  it('charges the Stars price of the chosen plan, once', async () => {
    const { service, getForCheckout, createInvoiceLink } = makeService();

    await service.createInvoice({ ...baseInvoiceDto });

    expect(getForCheckout).toHaveBeenCalledWith('plan-90', 'stars', 'XTR');
    expect(createInvoiceLink).toHaveBeenCalledWith('Sub', 'desc', expect.any(String), '', 'XTR', [
      { label: 'Sub', amount: 700 },
    ]);
  });

  it('records the plan period in days, not a fixed one', async () => {
    const { service, repo } = makeService();

    await service.createInvoice({ ...baseInvoiceDto });

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ selectedPeriod: 90, starsAmount: 700 }),
    );
  });

  it('rejects a subscription invoice that names no plan', async () => {
    const { service, repo } = makeService();

    await expect(
      service.createInvoice({ ...baseInvoiceDto, planId: undefined }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('prices an extra device from its own amount without a plan', async () => {
    const { service, repo, getForCheckout } = makeService();

    await service.createInvoice({ ...baseInvoiceDto, planId: undefined, purpose: 'extra_device' });

    expect(getForCheckout).not.toHaveBeenCalled();
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ starsAmount: 250 }));
  });
});

describe('TelegramStarsService.createInvoice (promo)', () => {
  it('validates and stores the normalized promo code', async () => {
    const { service, repo, resolve } = makeService();

    await service.createInvoice({ ...baseInvoiceDto, promoCode: ' free2 ', userStatus: 'EXPIRED' });

    expect(resolve).toHaveBeenCalledWith(' free2 ', expect.objectContaining({ userId: 1000 }));
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ promoCode: 'FREE2' }));
  });

  it('stores null when no promo code is given', async () => {
    const { service, repo, resolve } = makeService();
    await service.createInvoice({ ...baseInvoiceDto });
    expect(resolve).not.toHaveBeenCalled();
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ promoCode: null }));
  });

  it('rejects an invalid promo with 400', async () => {
    const { service } = makeService(async () => {
      throw new PromoInvalidError('nope', 'invalid');
    });
    await expect(
      service.createInvoice({ ...baseInvoiceDto, promoCode: 'BAD' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('charges a percentage promo off the Stars price, in whole stars', async () => {
    const { service, repo, createInvoiceLink } = makeService(async () => ({
      type: 'percentage',
      percent: 10,
    }));

    await service.createInvoice({ ...baseInvoiceDto, promoCode: 'ADMIN' });

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ starsAmount: 630, promoCode: 'ADMIN' }),
    );
    expect(createInvoiceLink).toHaveBeenCalledWith('Sub', 'desc', expect.any(String), '', 'XTR', [
      { label: 'Sub', amount: 630 },
    ]);
  });

  it('rounds a discounted price to a whole number of stars', async () => {
    const { service, repo, getForCheckout } = makeService(async () => ({
      type: 'percentage',
      percent: 33,
    }));
    getForCheckout.mockResolvedValue({ billingPeriod: 30, basePrice: 190 });

    await service.createInvoice({ ...baseInvoiceDto, promoCode: 'THIRD' });

    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ starsAmount: 127 }));
  });

  it('never charges less than one star', async () => {
    const { service, repo } = makeService(async () => ({ type: 'percentage', percent: 100 }));

    await service.createInvoice({ ...baseInvoiceDto, promoCode: 'FREE' });

    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ starsAmount: 1 }));
  });

  it('keeps the full price for a promo that grants bonus days', async () => {
    const { service, repo } = makeService();

    await service.createInvoice({ ...baseInvoiceDto, promoCode: 'FREE2' });

    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ starsAmount: 700 }));
  });

  it('does not validate a promo for extra_device purchases', async () => {
    const { service, repo, resolve } = makeService();
    await service.createInvoice({ ...baseInvoiceDto, purpose: 'extra_device', promoCode: 'FREE2' });
    expect(resolve).not.toHaveBeenCalled();
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ promoCode: null }));
  });
});

describe('TelegramStarsService.handlePaymentSucceeded (promo)', () => {
  it('passes the stored promo to handleUserUpdates', async () => {
    const { service, repo, handleUserUpdates } = makeService();
    (repo.findOneBy as any).mockResolvedValue({
      id: 'rec-1',
      userId: 1000,
      selectedPeriod: 1,
      status: 'pending',
      purpose: 'subscription',
      promoCode: 'FREE2',
    });

    await service.handlePaymentSucceeded({
      paymentRecordId: 'rec-1',
      telegramPaymentChargeId: 'charge-1',
    });

    expect(handleUserUpdates).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1000,
        selectedPeriod: 1,
        promo: { code: 'FREE2', provider: 'stars', paymentId: 'rec-1' },
      }),
    );
  });
});

describe('TelegramStarsService — analytics', () => {
  // checkout_started is the frontend's to report, where the payer starts it.
  it('reports no checkout_started when it creates an invoice', async () => {
    const { service } = makeService();

    await service.createInvoice(baseInvoiceDto);

    expect((service as any).analyticsClient.track).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: 'checkout_started' }),
    );
  });

  it('records the purpose and settled amount on payment_succeeded', async () => {
    const { service, repo } = makeService();
    (repo.findOneBy as any).mockResolvedValue({
      id: 'rec-1',
      userId: 1000,
      selectedPeriod: 1,
      status: 'pending',
      purpose: 'subscription',
      starsAmount: 500,
      promoCode: null,
    });

    await service.handlePaymentSucceeded({
      paymentRecordId: 'rec-1',
      telegramPaymentChargeId: 'charge-1',
    });

    expect((service as any).analyticsClient.track).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'payment_succeeded',
        purpose: 'subscription',
        amount: '500',
        currency: 'XTR',
      }),
    );
  });
});
