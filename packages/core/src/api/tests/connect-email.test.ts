import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRemnawaveApi } from '../apps/remnawave';
import { createApiClient } from '../client';

const fetchMock = vi.fn();

const lastRequest = () => {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return {
    url,
    headers: init.headers as Record<string, string>,
    body: JSON.parse(String(init.body)) as unknown,
  };
};

const createApi = () =>
  createRemnawaveApi(
    createApiClient({
      baseUrl: 'https://api.test',
      getHeaders: () => ({ 'X-Telegram-Init-Data': 'signed-init-data' }),
    }),
  );

describe('connectEmail', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: 1 }), { status: 200 }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('sends only the Telegram credential when no login token is given', async () => {
    await createApi().connectEmail('new@example.com', { referralCode: 'Nw.sig' });

    expect(lastRequest()).toEqual({
      url: 'https://api.test/users/connect/email',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Init-Data': 'signed-init-data',
      },
      body: { email: 'new@example.com', referralCode: 'Nw.sig' },
    });
  });

  it('proves the email with the login token alongside the Telegram credential', async () => {
    await createApi().connectEmail('owner@example.com', { loginToken: 'login-token' });

    expect(lastRequest()).toEqual({
      url: 'https://api.test/users/connect/email',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Init-Data': 'signed-init-data',
        Authorization: 'Bearer login-token',
      },
      body: { email: 'owner@example.com' },
    });
  });
});
