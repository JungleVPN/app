/**
 * UserService.createUser — referral wiring.
 *
 * Referral rows are keyed by remnawave userId. A brand-new Telegram user has no
 * panel id until their account is actually created here, so this is the earliest
 * point an inviter/invited pairing can be recorded. When the caller passes a
 * signed referral code, createUser verifies it and notifies the referrals
 * service with { inviterId, invitedId: <new user's id> } after the account is
 * created.
 */

import 'reflect-metadata';
import * as process from 'node:process';
import type { ConfigService } from '@nestjs/config';
import { generateReferralCode } from '@workspace/types/referral-code';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyticsClientService } from '../analytics/analytics-client.service';
import type { RemnaPanelClient } from '../common/remna-panel.client';
import { UserService } from './user.service';

const mockAxiosPost = vi.fn();
vi.mock('axios', () => ({
  default: { post: (...args: any[]) => mockAxiosPost(...args) },
}));

const NEW_USER_ID = 4821;
const INVITER_ID = 1337;
const SECRET = 'referral-secret';
const REFERRAL_CODE = generateReferralCode(INVITER_ID, SECRET);

function makeService() {
  const panelClient = {
    request: vi.fn().mockResolvedValue({ id: NEW_USER_ID, telegramId: 555 }),
  } as unknown as RemnaPanelClient;

  const configService = {
    get: vi.fn((key: string, fallback?: unknown) =>
      key === 'REFERRAL_CODE_SECRET' ? SECRET : fallback,
    ),
    getOrThrow: vi.fn((_key: string) => 'squad-ru'),
  } as unknown as ConfigService;

  const analyticsClient = {
    track: vi.fn().mockResolvedValue(undefined),
  } as unknown as AnalyticsClientService;

  const service = new UserService(panelClient, configService, analyticsClient);
  return { service, panelClient };
}

describe('UserService.createUser — referral wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.INTER_SERVICE_SECRET = 'secret';
    mockAxiosPost.mockResolvedValue({ data: { success: true } });
  });

  it('notifies the referrals service with the new user id when a signed referral code is provided', async () => {
    const { service } = makeService();

    await service.createUser({ telegramId: 111, referralCode: REFERRAL_CODE } as any);

    expect(mockAxiosPost).toHaveBeenCalledTimes(1);
    const [url, body] = mockAxiosPost.mock.calls[0];
    expect(url).toEqual(expect.stringContaining('/referrals'));
    expect(body).toEqual({ inviterId: INVITER_ID, invitedId: NEW_USER_ID });
  });

  it('does not call the referrals service when no referral code is provided', async () => {
    const { service } = makeService();

    await service.createUser({ telegramId: 111 } as any);

    expect(mockAxiosPost).not.toHaveBeenCalled();
  });

  it('does not forward the referral code to the remnawave panel create-user payload', async () => {
    const { service, panelClient } = makeService();

    await service.createUser({ telegramId: 111, referralCode: REFERRAL_CODE } as any);

    const requestArg = (panelClient.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(requestArg.body).not.toHaveProperty('referralCode');
  });

  it('still returns the created user when the referral notification fails', async () => {
    mockAxiosPost.mockRejectedValue(new Error('referrals unreachable'));
    const { service } = makeService();

    const result = await service.createUser({
      telegramId: 111,
      referralCode: REFERRAL_CODE,
    } as any);

    expect(result.id).toBe(NEW_USER_ID);
  });
});
