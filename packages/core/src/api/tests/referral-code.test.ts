import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRemnawaveApi } from '../apps/remnawave';
import { createApiClient } from '../client';

const fetchMock = vi.fn();

const createApi = () =>
  createRemnawaveApi(
    createApiClient({
      baseUrl: 'https://api.test',
      getHeaders: () => ({ 'X-Telegram-Init-Data': 'signed-init-data' }),
    }),
  );

describe('getMyReferralCode', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("returns the signed-in user's referral code", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ referralCode: 'MTMzNw.sig' }), { status: 200 }),
    );

    await expect(createApi().getMyReferralCode()).resolves.toBe('MTMzNw.sig');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.test/users/me/referral-code');
  });

  it('returns null when no code is issued', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ referralCode: null }), { status: 200 }),
    );

    await expect(createApi().getMyReferralCode()).resolves.toBeNull();
  });
});
