import { describe, expect, it, vi } from 'vitest';
import { decodeStartPayload } from '../utils/url';
import { ReferralService } from './referral.service';

const SECRET = 'bot-referral-secret';
const TELEGRAM_START_PARAMETER = /^[A-Za-z0-9_-]{1,64}$/;

const inviteLinkFor = (userId: number): URL => {
  vi.stubEnv('REFERRAL_CODE_SECRET', SECRET);
  vi.stubEnv('TELEGRAM_BOT_USERNAME', 'jungle_test_bot');
  const link = new URL(new ReferralService().getUserReferralLink(userId));
  vi.unstubAllEnvs();
  return link;
};

describe('a user’s invite link', () => {
  it('carries a start parameter Telegram will deliver to the bot', () => {
    const startParameter = inviteLinkFor(1337).searchParams.get('start') ?? '';

    expect(startParameter).toMatch(TELEGRAM_START_PARAMETER);
  });

  it('is recognised by /start as a referral from that user', () => {
    const startParameter = inviteLinkFor(1337).searchParams.get('start') ?? '';

    expect(decodeStartPayload(startParameter, SECRET)).toEqual({
      type: 'referral',
      value: startParameter.slice('ref_'.length),
    });
  });
});
