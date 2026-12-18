import 'reflect-metadata';
import { RemnaUserResolverService } from '@payments/auth/remna-user-resolver.service';
import { describe, expect, it, vi } from 'vitest';

const config = () =>
  ({
    getOrThrow: (key: string) =>
      key === 'REMNAWAVE_URL' ? 'http://remnawave' : 'inter-service-secret',
  }) as never;

const resolverWith = (http: { get?: unknown; post?: unknown }) => {
  const service = new RemnaUserResolverService(config());
  Object.assign(service as unknown as { http: unknown }, { http });
  return service;
};

describe('RemnaUserResolverService.resolveOrCreate', () => {
  it('bills the existing account when one already owns the email', async () => {
    const post = vi.fn();
    const service = resolverWith({
      get: vi.fn().mockResolvedValue({ data: [{ id: 7 }] }),
      post,
    });

    await expect(service.resolveOrCreate(undefined, 'payer@test.com')).resolves.toBe(7);
    expect(post).not.toHaveBeenCalled();
  });

  it('creates an account when the email is new, and bills the created user', async () => {
    const post = vi.fn().mockResolvedValue({ data: { id: 11 } });
    const service = resolverWith({ get: vi.fn().mockResolvedValue({ data: [] }), post });

    await expect(service.resolveOrCreate(undefined, 'new@test.com')).resolves.toBe(11);
    expect(post).toHaveBeenCalledWith(
      '/users',
      expect.objectContaining({ email: 'new@test.com' }),
      expect.anything(),
    );
  });

  it('creates an account when the lookup itself fails, rather than dropping the sale', async () => {
    const post = vi.fn().mockResolvedValue({ data: { id: 12 } });
    const service = resolverWith({ get: vi.fn().mockRejectedValue(new Error('panel down')), post });

    await expect(service.resolveOrCreate(undefined, 'new@test.com')).resolves.toBe(12);
  });

  it('forwards the referral and origin so signup attribution and squad survive', async () => {
    const post = vi.fn().mockResolvedValue({ data: { id: 13 } });
    const service = resolverWith({ get: vi.fn().mockResolvedValue({ data: [] }), post });

    await service.resolveOrCreate(undefined, 'new@test.com', {
      referralCode: 'OTk.sig',
      origin: 'https://jungle-vpn.com',
    });

    expect(post).toHaveBeenCalledWith(
      '/users',
      { email: 'new@test.com', referralCode: 'OTk.sig' },
      expect.objectContaining({ headers: { origin: 'https://jungle-vpn.com' } }),
    );
  });

  it('reports a failure to create rather than returning an unusable id', async () => {
    const service = resolverWith({
      get: vi.fn().mockResolvedValue({ data: [] }),
      post: vi.fn().mockResolvedValue({ data: {} }),
    });

    await expect(service.resolveOrCreate(undefined, 'new@test.com')).rejects.toThrow();
  });
});

describe('RemnaUserResolverService.resolveOrCreate — a Telegram payer with no account yet', () => {
  /** A panel holding one account per lookup route; any other route finds nothing. */
  const panelWith = (accounts: Record<string, number>) =>
    vi.fn((url: string) =>
      Promise.resolve({ data: url in accounts ? [{ id: accounts[url] }] : [] }),
    );

  it('bills the account that already owns the Telegram id', async () => {
    const post = vi.fn();
    const service = resolverWith({ get: panelWith({ '/users/by-telegram-id/42': 9 }), post });

    await expect(service.resolveOrCreate(undefined, undefined, { telegramId: 42 })).resolves.toBe(
      9,
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('creates the account with the Telegram id and no trial, since the payment bought its access', async () => {
    const post = vi.fn().mockResolvedValue({ data: { id: 21 } });
    const service = resolverWith({ get: panelWith({}), post });

    await expect(service.resolveOrCreate(undefined, undefined, { telegramId: 42 })).resolves.toBe(
      21,
    );
    expect(post).toHaveBeenCalledWith(
      '/users',
      { telegramId: 42, trial: false },
      expect.anything(),
    );
  });

  it('prefers the Telegram account over the one owning the email', async () => {
    const service = resolverWith({
      get: panelWith({ '/users/by-telegram-id/42': 9, '/users/by-email/payer@test.com': 7 }),
      post: vi.fn(),
    });

    await expect(
      service.resolveOrCreate(undefined, 'payer@test.com', { telegramId: 42 }),
    ).resolves.toBe(9);
  });

  it('prefers the account named by its id over the Telegram one', async () => {
    const get = vi.fn((url: string) =>
      Promise.resolve({ data: url === '/users/5' ? { id: 5 } : [{ id: 9 }] }),
    );
    const service = resolverWith({ get, post: vi.fn() });

    await expect(service.resolveOrCreate('5', undefined, { telegramId: 42 })).resolves.toBe(5);
  });

  it('creates the account when the Telegram lookup itself fails, rather than dropping the sale', async () => {
    const post = vi.fn().mockResolvedValue({ data: { id: 22 } });
    const service = resolverWith({ get: vi.fn().mockRejectedValue(new Error('panel down')), post });

    await expect(service.resolveOrCreate(undefined, undefined, { telegramId: 42 })).resolves.toBe(
      22,
    );
  });
});

describe('RemnaUserResolverService.getExpiry', () => {
  it("returns when the user's subscription expires", async () => {
    const get = vi.fn().mockResolvedValue({
      data: { id: 2871, expireAt: '2026-10-15T10:00:00.000Z' },
    });
    const service = resolverWith({ get });

    await expect(service.getExpiry(2871)).resolves.toEqual(new Date('2026-10-15T10:00:00.000Z'));
    expect(get).toHaveBeenCalledWith('/users/2871');
  });

  it('returns null when the panel has no such user', async () => {
    const service = resolverWith({ get: vi.fn().mockResolvedValue({ data: null }) });

    await expect(service.getExpiry(2871)).resolves.toBeNull();
  });

  it('lets a failed lookup surface rather than guessing an expiry', async () => {
    const service = resolverWith({ get: vi.fn().mockRejectedValue(new Error('panel down')) });

    await expect(service.getExpiry(2871)).rejects.toThrow('panel down');
  });
});
