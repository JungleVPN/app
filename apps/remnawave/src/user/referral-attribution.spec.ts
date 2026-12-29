import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { generateReferralCode } from '@workspace/types/referral-code';
import { describe, expect, it, vi } from 'vitest';
import type { AnalyticsClientService } from '../analytics/analytics-client.service';
import type { AnyCredentialRequest } from '../auth/any-credential.guard';
import type { RemnaPanelClient } from '../common/remna-panel.client';
import type { HwidService } from '../hwid/hwid.service';
import type { ChannelGateService } from './channel-gate.service';
import { ConnectController } from './connect.controller';
import { MeController } from './me.controller';
import { UserService } from './user.service';

/** A channel gate that lets everyone through; it has its own spec. */
const openGate = {
  requirementFor: async () => ({ required: false }),
} as unknown as ChannelGateService;

const referralPosts = vi.hoisted(() => [] as Array<{ url: string; body: unknown }>);

vi.mock('axios', () => ({
  default: {
    post: async (url: string, body: unknown) => {
      referralPosts.push({ url, body });
      return { data: { success: true } };
    },
  },
}));

const SECRET = 'test-referral-secret';
const INVITER_ID = 1337;
const NEW_USER_ID = 4821;

const createUserService = (env: Record<string, string>) => {
  const panelClient = {
    request: async () => ({ id: NEW_USER_ID, telegramId: null, email: null, users: [] }),
  } as unknown as RemnaPanelClient;
  const analyticsClient = { track: async () => undefined } as unknown as AnalyticsClientService;
  const config = new ConfigService({ RU_INTERNAL_SQUAD: 'squad-ru', ...env });
  return new UserService(panelClient, config, analyticsClient);
};

const createController = (env: Record<string, string> = { REFERRAL_CODE_SECRET: SECRET }) => {
  referralPosts.length = 0;
  return new ConnectController(createUserService(env), openGate);
};

const createMeController = (env: Record<string, string> = { REFERRAL_CODE_SECRET: SECRET }) =>
  new MeController(createUserService(env), {} as HwidService);

const telegramRequest = (): AnyCredentialRequest => ({
  authenticatedTelegramId: 555,
  headers: {},
});

const webRequest = (): AnyCredentialRequest => ({
  authenticatedEmail: 'invited@example.com',
  headers: {},
});

const recordedReferrals = () =>
  referralPosts.filter(({ url }) => url.includes('/referrals')).map(({ body }) => body);

describe('referral attribution on account creation', () => {
  it('records the inviter of a validly signed referral code from a Telegram signup', async () => {
    const controller = createController();

    await controller.connectEmail(telegramRequest(), {
      email: '',
      referralCode: generateReferralCode(INVITER_ID, SECRET),
    });

    expect(recordedReferrals()).toEqual([{ inviterId: INVITER_ID, invitedId: NEW_USER_ID }]);
  });

  it('records the inviter of a validly signed referral code from a web signup', async () => {
    const controller = createController();

    await controller.connectEmail(webRequest(), {
      email: 'ignored@example.com',
      referralCode: generateReferralCode(INVITER_ID, SECRET),
    });

    expect(recordedReferrals()).toEqual([{ inviterId: INVITER_ID, invitedId: NEW_USER_ID }]);
  });

  it('ignores a bare inviterId and still creates the account', async () => {
    const controller = createController();
    const body = { email: '', inviterId: 5 };

    const user = await controller.connectEmail(telegramRequest(), body);

    expect(user?.id).toBe(NEW_USER_ID);
    expect(recordedReferrals()).toEqual([]);
  });

  it('ignores a bare inviterId on a web signup', async () => {
    const controller = createController();
    const body = { email: 'ignored@example.com', inviterId: 5 };

    const user = await controller.connectEmail(webRequest(), body);

    expect(user?.id).toBe(NEW_USER_ID);
    expect(recordedReferrals()).toEqual([]);
  });

  it('ignores a bare numeric id sent as the referral code', async () => {
    const controller = createController();

    const user = await controller.connectEmail(telegramRequest(), { email: '', referralCode: '5' });

    expect(user?.id).toBe(NEW_USER_ID);
    expect(recordedReferrals()).toEqual([]);
  });

  it('ignores a referral code signed with another secret', async () => {
    const controller = createController();

    await controller.connectEmail(telegramRequest(), {
      email: '',
      referralCode: generateReferralCode(INVITER_ID, 'attacker-secret'),
    });

    expect(recordedReferrals()).toEqual([]);
  });

  it('records no referral when the signing secret is not configured', async () => {
    const controller = createController({});

    await controller.connectEmail(telegramRequest(), {
      email: '',
      referralCode: generateReferralCode(INVITER_ID, ''),
    });

    expect(recordedReferrals()).toEqual([]);
  });
});

describe("the signed-in user's referral code", () => {
  it('is a code that attributes a new signup to that user', async () => {
    const { referralCode } = await createMeController().getReferralCode(INVITER_ID);
    const controller = createController();

    await controller.connectEmail(telegramRequest(), {
      email: '',
      referralCode: referralCode ?? '',
    });

    expect(recordedReferrals()).toEqual([{ inviterId: INVITER_ID, invitedId: NEW_USER_ID }]);
  });

  it('is not issued when the signing secret is not configured', async () => {
    const result = await createMeController({}).getReferralCode(INVITER_ID);

    expect(result).toEqual({ referralCode: null });
  });
});
