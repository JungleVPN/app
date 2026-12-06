import 'reflect-metadata';
import type { AnalyticsEvent as AnalyticsEventEntity } from '@workspace/database';
import type { CreateUserResponseDto } from '@workspace/types';
import type { Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PostHogService } from '../posthog/posthog.service';
import { EventsService } from './events.service';

vi.mock('@workspace/database', () => ({
  AnalyticsEvent: class {},
  UserAttribution: class {},
}));

function buildRepo(save = vi.fn().mockResolvedValue(undefined)) {
  return { save } as unknown as Repository<AnalyticsEventEntity>;
}

function buildPostHog(
  capture = vi.fn(),
  identify = vi.fn(),
  alias = vi.fn(),
  flush = vi.fn().mockResolvedValue(undefined),
) {
  return { capture, identify, alias, flush } as unknown as PostHogService;
}

function buildService({
  repo = buildRepo(),
  postHog = buildPostHog(),
  attributionRepo = { save: vi.fn().mockResolvedValue(undefined) } as unknown as Repository<any>,
} = {}) {
  const service = new EventsService(attributionRepo, repo, postHog);
  return { service, repo, postHog, attributionRepo };
}

describe('EventsService.trackEvent()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('persistence', () => {
    it('saves bot_started with telegramId, email and adCode; userId null', async () => {
      const save = vi.fn().mockResolvedValue(undefined);
      const { service } = buildService({ repo: buildRepo(save) });

      await service.trackEvent({
        event: 'bot_started',
        telegramId: 123456,
        email: 'u@test.com',
        adCode: 'summer24',
        isReturningUser: false,
      });

      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'bot_started',
          telegramId: 123456,
          email: 'u@test.com',
          adCode: 'summer24',
          userId: null,
        }),
      );
    });

    it('saves payment_succeeded with userId; telegramId and adCode null', async () => {
      const save = vi.fn().mockResolvedValue(undefined);
      const { service } = buildService({ repo: buildRepo(save) });

      await service.trackEvent({
        event: 'payment_succeeded',
        userId: 1000,
        provider: 'stripe',
        purpose: 'subscription',
        selectedPeriod: 30,
        isFirstPayment: true,
        isAutoPayment: false,
      });

      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'payment_succeeded',
          userId: 1000,
          telegramId: null,
          adCode: null,
        }),
      );
    });

    it('does not throw when the repo rejects', async () => {
      const save = vi.fn().mockRejectedValue(new Error('db error'));
      const { service } = buildService({ repo: buildRepo(save) });

      await expect(
        service.trackEvent({ event: 'subscription_expired', userId: 1001 }),
      ).resolves.toBeUndefined();
    });
  });

  describe('PostHog capture', () => {
    it('uses userId as distinctId when present', async () => {
      const capture = vi.fn();
      const { service } = buildService({ postHog: buildPostHog(capture) });

      await service.trackEvent({
        event: 'payment_succeeded',
        userId: 1000,
        provider: 'yookassa',
        purpose: 'subscription',
        selectedPeriod: 30,
        isFirstPayment: false,
        isAutoPayment: true,
      });

      expect(capture).toHaveBeenCalledWith('1000', 'payment_succeeded', expect.any(Object));
    });

    it('uses tg: prefix as distinctId when only telegramId is present', async () => {
      const capture = vi.fn();
      const { service } = buildService({ postHog: buildPostHog(capture) });

      await service.trackEvent({
        event: 'bot_started',
        telegramId: 999,
        email: null,
        adCode: null,
        isReturningUser: true,
      });

      expect(capture).toHaveBeenCalledWith('tg:999', 'bot_started', expect.any(Object));
    });

    it('skips PostHog when a malformed event arrives with no identity', async () => {
      const capture = vi.fn();
      const { service } = buildService({ postHog: buildPostHog(capture) });

      await service.trackEvent(JSON.parse('{"event":"referral_linked","inviterUserId":1002}'));

      expect(capture).not.toHaveBeenCalled();
    });

    it('keys referral_linked by the invited user and keeps the inviter as a property', async () => {
      const capture = vi.fn();
      const { service } = buildService({ postHog: buildPostHog(capture) });

      await service.trackEvent({
        event: 'referral_linked',
        invitedUserId: 3440,
        inviterUserId: 846,
      });

      expect(capture).toHaveBeenCalledWith(
        '3440',
        'referral_linked',
        expect.objectContaining({ inviterUserId: 846 }),
      );
    });

    it('keys referral_reward_granted by the invited user and keeps the inviter as a property', async () => {
      const capture = vi.fn();
      const { service } = buildService({ postHog: buildPostHog(capture) });

      await service.trackEvent({
        event: 'referral_reward_granted',
        invitedUserId: 1001,
        inviterUserId: 1002,
      });

      expect(capture).toHaveBeenCalledWith(
        '1001',
        'referral_reward_granted',
        expect.objectContaining({ inviterUserId: 1002 }),
      );
    });

    it('keys a payment_error without a user by its payment id', async () => {
      const capture = vi.fn();
      const { service } = buildService({ postHog: buildPostHog(capture) });

      await service.trackEvent({
        event: 'payment_error',
        kind: 'webhook_failed',
        provider: 'yookassa',
        userId: null,
        paymentId: 'pay_1',
        reason: 'boom',
      });

      expect(capture).toHaveBeenCalledWith(
        'payment:yookassa:pay_1',
        'payment_error',
        expect.objectContaining({ kind: 'webhook_failed' }),
      );
    });

    it('keys a payment_error with neither user nor payment by its provider', async () => {
      const capture = vi.fn();
      const { service } = buildService({ postHog: buildPostHog(capture) });

      await service.trackEvent({
        event: 'payment_error',
        kind: 'webhook_failed',
        provider: 'whop',
        userId: null,
        paymentId: null,
        reason: 'invalid signature',
      });

      expect(capture).toHaveBeenCalledWith(
        'payment:whop:unknown',
        'payment_error',
        expect.objectContaining({ reason: 'invalid signature' }),
      );
    });

    it('does not throw when PostHog capture throws', async () => {
      const capture = vi.fn().mockImplementation(() => {
        throw new Error('posthog down');
      });
      const { service } = buildService({ postHog: buildPostHog(capture) });

      await expect(
        service.trackEvent({ event: 'subscription_expired', userId: 1001 }),
      ).resolves.toBeUndefined();
    });

    describe('revenue-critical flush', () => {
      it('flushes immediately after capturing payment_succeeded', async () => {
        const flush = vi.fn().mockResolvedValue(undefined);
        const { service } = buildService({
          postHog: buildPostHog(undefined, undefined, undefined, flush),
        });

        await service.trackEvent({
          event: 'payment_succeeded',
          userId: 1000,
          provider: 'stripe',
          purpose: 'subscription',
          selectedPeriod: 30,
          isFirstPayment: true,
          isAutoPayment: false,
        });

        expect(flush).toHaveBeenCalledOnce();
      });

      it.each([
        'payment_error',
        'autopayment_failed',
      ] as const)('flushes immediately after capturing %s', async (event) => {
        const flush = vi.fn().mockResolvedValue(undefined);
        const { service } = buildService({
          postHog: buildPostHog(undefined, undefined, undefined, flush),
        });

        await service.trackEvent(
          event === 'payment_error'
            ? {
                event,
                kind: 'duplicate_payment',
                provider: 'yookassa',
                userId: 1000,
                paymentId: 'pay_1',
                reason: 'replay',
              }
            : { event, userId: 1000, provider: 'yookassa', reason: 'insufficient_funds' },
        );

        expect(flush).toHaveBeenCalledOnce();
      });

      it('does not flush for non-revenue-critical events', async () => {
        const flush = vi.fn().mockResolvedValue(undefined);
        const { service } = buildService({
          postHog: buildPostHog(undefined, undefined, undefined, flush),
        });

        await service.trackEvent({
          event: 'bot_started',
          telegramId: 999,
          email: null,
          adCode: null,
          isReturningUser: true,
        });

        expect(flush).not.toHaveBeenCalled();
      });
    });

    // An existing account opening the mini app ties its Telegram identity (bot
    // starts and opens captured under `tg:`) to the account's payments.
    describe('identity merge on events carrying both ids', () => {
      it('aliases tg: into the userId when a mini app open names the account', async () => {
        const alias = vi.fn();
        const capture = vi.fn();
        const { service } = buildService({ postHog: buildPostHog(capture, undefined, alias) });

        await service.trackEvent({
          event: 'tma_opened',
          telegramId: 999,
          userId: 2000,
          email: null,
        });

        expect(alias).toHaveBeenCalledWith('tg:999', '2000');
        expect(capture).toHaveBeenCalledWith('2000', 'tma_opened', expect.anything());
      });

      it('aliases nothing for a mini app open without an account', async () => {
        const alias = vi.fn();
        const { service } = buildService({ postHog: buildPostHog(undefined, undefined, alias) });

        await service.trackEvent({
          event: 'tma_opened',
          telegramId: 999,
          userId: null,
          email: null,
        });

        expect(alias).not.toHaveBeenCalled();
      });
    });

    describe('identity merge on user_created', () => {
      it('aliases the pre-signup tg: distinct id into the canonical userId', async () => {
        const alias = vi.fn();
        const { service } = buildService({ postHog: buildPostHog(undefined, undefined, alias) });

        await service.trackEvent({
          event: 'user_created',
          userId: 2000,
          telegramId: 999,
          email: null,
        });

        expect(alias).toHaveBeenCalledWith('tg:999', '2000');
      });

      // A web signup has no Telegram account. Aliasing `tg:0` (or `tg:null`)
      // would merge every such signup into one person.
      it.each([
        0,
        null,
      ])('does not alias a tg: id for a signup whose telegramId is %s', async (telegramId) => {
        const alias = vi.fn();
        const { service } = buildService({ postHog: buildPostHog(undefined, undefined, alias) });

        await service.trackEvent({ event: 'user_created', userId: 2000, telegramId, email: null });

        expect(alias).not.toHaveBeenCalledWith(expect.stringMatching(/^tg:/), expect.anything());
      });

      it('does not throw when PostHog alias throws', async () => {
        const alias = vi.fn().mockImplementation(() => {
          throw new Error('posthog down');
        });
        const { service } = buildService({ postHog: buildPostHog(undefined, undefined, alias) });

        await expect(
          service.trackEvent({ event: 'user_created', userId: 2000, telegramId: 999, email: null }),
        ).resolves.toBeUndefined();
      });
    });
  });
});

describe('EventsService.trackUserCreated()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const user = { id: 2000, telegramId: 555, email: 'u@test.com' } as CreateUserResponseDto;

  it('identifies the user by their id with the full attribution as $set_once', async () => {
    const identify = vi.fn();
    const { service } = buildService({ postHog: buildPostHog(undefined, identify) });

    await service.trackUserCreated(user, {
      platform: 'web',
      source: 'google',
      medium: 'cpc',
      campaign: 'summer24',
      adset: 'adset-1',
      ad: 'ad-1',
      clickId: 'gclid-123',
      adCode: 'promo-1',
    });

    expect(identify).toHaveBeenCalledWith('2000', {
      $set_once: {
        attribution_platform: 'web',
        attribution_source: 'google',
        attribution_medium: 'cpc',
        attribution_campaign: 'summer24',
        attribution_adset: 'adset-1',
        attribution_ad: 'ad-1',
        attribution_click_id: 'gclid-123',
        attribution_ad_code: 'promo-1',
      },
    });
  });

  it('omits attribution fields that were never captured', async () => {
    const identify = vi.fn();
    const { service } = buildService({ postHog: buildPostHog(undefined, identify) });

    await service.trackUserCreated(user, { platform: 'telegram', adCode: 'promo-1' });

    expect(identify).toHaveBeenCalledWith('2000', {
      $set_once: {
        attribution_platform: 'telegram',
        attribution_ad_code: 'promo-1',
      },
    });
  });

  it('still persists attribution to the db when PostHog identify throws', async () => {
    const identify = vi.fn().mockImplementation(() => {
      throw new Error('posthog down');
    });
    const save = vi.fn().mockResolvedValue(undefined);
    const attributionRepo = { save } as unknown as Repository<any>;
    const { service } = buildService({
      postHog: buildPostHog(undefined, identify),
      attributionRepo,
    });

    await expect(service.trackUserCreated(user, { platform: 'web' })).resolves.toBeUndefined();

    expect(save).toHaveBeenCalledWith(expect.objectContaining({ userId: 2000 }));
  });
});
