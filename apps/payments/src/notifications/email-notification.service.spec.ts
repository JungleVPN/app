import 'reflect-metadata';
import * as process from 'node:process';
import type { AdminService } from '@payments/admin/admin.service';
import type { Payments } from '@workspace/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailNotificationService } from './email-notification.service';

const mockAxiosPost = vi.fn();
const mockAxiosGet = vi.fn();
const isAxiosError = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && (err as any).isAxiosError === true;

vi.mock('axios', () => ({
  default: {
    post: (...args: unknown[]) => mockAxiosPost(...args),
    get: (...args: unknown[]) => mockAxiosGet(...args),
  },
  isAxiosError: (err: unknown) => isAxiosError(err),
}));

const remnawaveUser = {
  id: 1000,
  username: 'test',
  status: 'ACTIVE',
  email: 'user@example.com',
  expireAt: new Date('2026-01-01T00:00:00.000Z'),
  telegramId: null,
  activeInternalSquads: [] as { uuid: string; name: string }[],
};

const makeExpiryEvent = (
  overrides: Partial<Payments.PaymentExpiryReminderEventPayload> = {},
): Payments.PaymentExpiryReminderEventPayload => ({
  userId: 1000,
  provider: 'yookassa',
  hoursRemaining: 24,
  remnawavePayload: {} as Payments.PaymentExpiryReminderEventPayload['remnawavePayload'],
  ...overrides,
});

const makePaymentSucceededEvent = (
  overrides: Partial<Payments.PaymentSucceededEventPayload> = {},
): Payments.PaymentSucceededEventPayload => ({
  userId: 1000,
  provider: 'yookassa',
  ...overrides,
});

const mockUserFetch = (userOverrides: Partial<typeof remnawaveUser> = {}) => {
  mockAxiosGet.mockImplementation(async (url: string) => {
    if (url.includes('/metadata')) return { data: {} };
    return { data: { ...remnawaveUser, ...userOverrides } };
  });
};

const makeAxiosError = (status: number, data: unknown = {}) => {
  const err = new Error('Request failed');
  (err as any).isAxiosError = true;
  (err as any).response = { status, data };
  return err;
};

const REQUIRED_ENV = {
  ZOHO_CLIENT_ID: 'client-id',
  ZOHO_CLIENT_SECRET: 'client-secret',
  ZOHO_REFRESH_TOKEN: 'refresh-token',
  ZOHO_ACCOUNT_ID: 'account-1',
};

const payerHistory = (hasPaid: boolean | Error) =>
  ({
    hasEverPaid: vi.fn(() =>
      hasPaid instanceof Error ? Promise.reject(hasPaid) : Promise.resolve(hasPaid),
    ),
  }) as unknown as AdminService;

const zohoSent = () =>
  mockAxiosPost.mock.calls.filter(([url]) => String(url).includes('/messages'));

const answerZoho = () =>
  mockAxiosPost.mockImplementation((url: string) =>
    Promise.resolve(
      url.includes('oauth')
        ? { data: { access_token: 'token-1', expires_in: 3600 } }
        : { data: { status: { code: 200 } } },
    ),
  );

describe('EmailNotificationService for a user who has never paid', () => {
  const withEnv = () => {
    for (const [key, value] of Object.entries(REQUIRED_ENV)) process.env[key] = value;
  };
  const clearEnv = () => {
    for (const key of Object.keys(REQUIRED_ENV)) delete process.env[key];
  };

  it.each([
    48, 24,
  ] as const)('leaves the %sh expiry email to the bot, which sends the trial version', async (hoursRemaining) => {
    vi.clearAllMocks();
    withEnv();
    mockUserFetch();
    answerZoho();

    await new EmailNotificationService(payerHistory(false)).onExpiryReminder(
      makeExpiryEvent({ hoursRemaining }),
    );

    expect(zohoSent()).toHaveLength(0);
    clearEnv();
  });

  it('leaves the no-payment-method email to the bot', async () => {
    vi.clearAllMocks();
    withEnv();
    mockUserFetch();
    answerZoho();

    await new EmailNotificationService(payerHistory(false)).onNoActiveMethod({
      userId: 1000,
      provider: 'yookassa',
      reason: 'no_active_method',
    });

    expect(zohoSent()).toHaveLength(0);
    clearEnv();
  });

  it('still emails a payer whose card is missing', async () => {
    vi.clearAllMocks();
    withEnv();
    mockUserFetch();
    answerZoho();

    await new EmailNotificationService(payerHistory(true)).onNoActiveMethod({
      userId: 1000,
      provider: 'yookassa',
      reason: 'no_active_method',
    });

    expect(zohoSent()).toHaveLength(1);
    clearEnv();
  });

  it('emails as for a payer when the payment history cannot be read', async () => {
    vi.clearAllMocks();
    withEnv();
    mockUserFetch();
    answerZoho();

    await new EmailNotificationService(payerHistory(new Error('db down'))).onExpiryReminder(
      makeExpiryEvent({ hoursRemaining: 48 }),
    );

    expect(zohoSent()).toHaveLength(1);
    clearEnv();
  });
});

describe('EmailNotificationService', () => {
  let service: InstanceType<typeof EmailNotificationService>;

  beforeEach(() => {
    vi.clearAllMocks();
    for (const [key, value] of Object.entries(REQUIRED_ENV)) {
      process.env[key] = value;
    }
    // resolveLocale hits remnawave; default it to a rejected/empty response so DEFAULT_LOCALE is used.
    mockAxiosGet.mockRejectedValue(new Error('not found'));
    service = new EmailNotificationService(payerHistory(true));
  });

  afterEach(() => {
    for (const key of Object.keys(REQUIRED_ENV)) {
      delete process.env[key];
    }
  });

  describe('onExpiryReminder', () => {
    it('skips sending when Zoho credentials are not configured', async () => {
      delete process.env.ZOHO_CLIENT_ID;
      mockUserFetch();

      await service.onExpiryReminder(makeExpiryEvent());

      expect(mockAxiosPost).not.toHaveBeenCalled();
    });

    it('skips sending when the user has no email', async () => {
      mockUserFetch({ email: undefined });

      await service.onExpiryReminder(makeExpiryEvent());

      expect(mockAxiosPost).not.toHaveBeenCalled();
    });

    it('fetches an access token and sends via the Zoho Mail API on the default (.eu) domain', async () => {
      mockUserFetch();
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.resolve({ data: { status: { code: 200 } } });
      });

      await service.onExpiryReminder(makeExpiryEvent());

      expect(mockAxiosPost).toHaveBeenCalledWith(
        'https://accounts.zoho.eu/oauth/v2/token',
        null,
        expect.objectContaining({
          params: expect.objectContaining({
            refresh_token: 'refresh-token',
            client_id: 'client-id',
            client_secret: 'client-secret',
            grant_type: 'refresh_token',
          }),
        }),
      );

      expect(mockAxiosPost).toHaveBeenCalledWith(
        'https://mail.zoho.eu/api/accounts/account-1/messages',
        expect.objectContaining({
          toAddress: 'user@example.com',
          fromAddress: '"JungleVPN Subscription" <notification@jungle-vpn.com>',
        }),
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Zoho-oauthtoken token-1' }),
        }),
      );
    });

    it('uses a custom sender display name when ZOHO_FROM_NAME is set', async () => {
      process.env.ZOHO_FROM_NAME = 'Jungle Support';
      mockUserFetch();
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.resolve({ data: { status: { code: 200 } } });
      });

      await service.onExpiryReminder(makeExpiryEvent());

      expect(mockAxiosPost).toHaveBeenCalledWith(
        'https://mail.zoho.eu/api/accounts/account-1/messages',
        expect.objectContaining({
          fromAddress: '"Jungle Support" <notification@jungle-vpn.com>',
        }),
        expect.anything(),
      );

      delete process.env.ZOHO_FROM_NAME;
    });

    it('uses a different Zoho data-center domain when ZOHO_API_DOMAIN is set', async () => {
      mockUserFetch();
      process.env.ZOHO_API_DOMAIN = 'zoho.com';
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.com')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.resolve({ data: { status: { code: 200 } } });
      });

      await service.onExpiryReminder(makeExpiryEvent());

      expect(mockAxiosPost).toHaveBeenCalledWith(
        'https://accounts.zoho.com/oauth/v2/token',
        null,
        expect.anything(),
      );
      expect(mockAxiosPost).toHaveBeenCalledWith(
        'https://mail.zoho.com/api/accounts/account-1/messages',
        expect.anything(),
        expect.anything(),
      );

      delete process.env.ZOHO_API_DOMAIN;
    });

    it('reuses the cached access token within its TTL', async () => {
      mockUserFetch();
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.resolve({ data: { status: { code: 200 } } });
      });

      await service.onExpiryReminder(makeExpiryEvent({ hoursRemaining: 24 }));
      await service.onExpiryReminder(makeExpiryEvent({ hoursRemaining: 48 }));

      const tokenCalls = mockAxiosPost.mock.calls.filter((call) =>
        String(call[0]).includes('accounts.zoho.eu'),
      );
      expect(tokenCalls).toHaveLength(1);
    });

    it('refetches the token once and retries after a 401, then succeeds', async () => {
      mockUserFetch();
      let tokenFetches = 0;
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          tokenFetches += 1;
          return Promise.resolve({
            data: { access_token: `token-${tokenFetches}`, expires_in: 3600 },
          });
        }
        if (url.includes('mail.zoho.eu')) {
          const sendCalls = mockAxiosPost.mock.calls.filter((call) =>
            String(call[0]).includes('mail.zoho.eu'),
          ).length;
          if (sendCalls === 1) {
            return Promise.reject(makeAxiosError(401, { status: { description: 'Unauthorized' } }));
          }
          return Promise.resolve({ data: { status: { code: 200 } } });
        }
        return Promise.reject(new Error('unexpected url'));
      });

      await expect(service.onExpiryReminder(makeExpiryEvent())).resolves.toBeUndefined();

      const tokenCalls = mockAxiosPost.mock.calls.filter((call) =>
        String(call[0]).includes('accounts.zoho.eu'),
      );
      const sendCalls = mockAxiosPost.mock.calls.filter((call) =>
        String(call[0]).includes('mail.zoho.eu'),
      );
      expect(tokenCalls).toHaveLength(2);
      expect(sendCalls).toHaveLength(2);
    });

    it('logs and swallows a non-401 send failure without throwing', async () => {
      mockUserFetch();
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.reject(makeAxiosError(500, { data: { errorCode: 'INTERNAL_ERROR' } }));
      });

      await expect(service.onExpiryReminder(makeExpiryEvent())).resolves.toBeUndefined();
    });

    it('logs and swallows a second 401 after the retry without throwing', async () => {
      mockUserFetch();
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.reject(makeAxiosError(401, { status: { description: 'Unauthorized' } }));
      });

      await expect(service.onExpiryReminder(makeExpiryEvent())).resolves.toBeUndefined();

      const sendCalls = mockAxiosPost.mock.calls.filter((call) =>
        String(call[0]).includes('mail.zoho.eu'),
      );
      expect(sendCalls).toHaveLength(2);
    });
  });

  describe('onPaymentSucceeded', () => {
    it('skips sending when Zoho credentials are not configured', async () => {
      delete process.env.ZOHO_CLIENT_ID;
      mockUserFetch();

      await service.onPaymentSucceeded(makePaymentSucceededEvent());

      expect(mockAxiosPost).not.toHaveBeenCalled();
    });

    it('skips sending when the user has no email', async () => {
      mockUserFetch({ email: undefined });

      await service.onPaymentSucceeded(makePaymentSucceededEvent());

      expect(mockAxiosPost).not.toHaveBeenCalled();
    });

    it('sends a payment success email to the user', async () => {
      mockUserFetch();
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.resolve({ data: { status: { code: 200 } } });
      });

      await service.onPaymentSucceeded(makePaymentSucceededEvent());

      expect(mockAxiosPost).toHaveBeenCalledWith(
        'https://mail.zoho.eu/api/accounts/account-1/messages',
        expect.objectContaining({
          toAddress: 'user@example.com',
          fromAddress: '"JungleVPN Subscription" <notification@jungle-vpn.com>',
        }),
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Zoho-oauthtoken token-1' }),
        }),
      );
    });

    // Locale comes from the user's remnawave metadata, so a Russian-speaking
    // customer is not mailed in English.
    it('writes the email in the language the user has chosen', async () => {
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.resolve({ data: { status: { code: 200 } } });
      });

      const subjectsFor = async (lang: string) => {
        mockAxiosPost.mockClear();
        mockAxiosGet.mockImplementation(async (url: string) => {
          if (url.includes('/metadata')) return { data: { lang } };
          return { data: remnawaveUser };
        });
        mockAxiosPost.mockImplementation((url: string) => {
          if (url.includes('accounts.zoho.eu')) {
            return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
          }
          return Promise.resolve({ data: { status: { code: 200 } } });
        });

        await service.onPaymentSucceeded(makePaymentSucceededEvent());

        const sendCall = mockAxiosPost.mock.calls.find((call) =>
          String(call[0]).includes('mail.zoho.eu'),
        );
        return sendCall?.[1].subject as string;
      };

      const english = await subjectsFor('en');
      const russian = await subjectsFor('ru');
      const indonesian = await subjectsFor('id');
      const hindi = await subjectsFor('hi');
      const portuguese = await subjectsFor('pt');
      const spanish = await subjectsFor('es');

      expect(english).not.toEqual(russian);
      expect(indonesian).not.toEqual(english);
      expect(hindi).not.toEqual(english);
      expect(portuguese).not.toEqual(english);
      expect(spanish).not.toEqual(english);
      expect(english).toMatch(/[a-z]/i);
      expect(russian).toMatch(/[а-яё]/i);
      expect(indonesian).toContain('Pembayaran diterima');
      expect(hindi).toContain('भुगतान मिल गया');
      expect(portuguese).toContain('Pagamento recebido');
      expect(spanish).toContain('Pago recibido');

      // Telegram reports regional tags such as `pt-br`, and that raw value is what lands in `lang`.
      expect(await subjectsFor('pt-br')).toBe(portuguese);
      expect(await subjectsFor('PT-BR')).toBe(portuguese);
      expect(await subjectsFor('es-419')).toBe(spanish);
      expect(await subjectsFor('en-US')).toBe(english);
    });

    it('logs and swallows a send failure without throwing', async () => {
      mockUserFetch();
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.reject(makeAxiosError(500, { data: { errorCode: 'INTERNAL_ERROR' } }));
      });

      await expect(
        service.onPaymentSucceeded(makePaymentSucceededEvent()),
      ).resolves.toBeUndefined();
    });
  });

  describe("site URL from the user's scope", () => {
    const supportEmail = process.env.SUPPORT_EMAIL;

    beforeEach(() => {
      process.env.SUPPORT_EMAIL = 'support@example.test';
      process.env.PUBLIC_DOMAIN_RU = 'ru-jungle.example';
      process.env.PUBLIC_DOMAIN_GLOBAL = 'jungle-vpn.com';
      mockAxiosPost.mockImplementation((url: string) => {
        if (url.includes('accounts.zoho.eu')) {
          return Promise.resolve({ data: { access_token: 'token-1', expires_in: 3600 } });
        }
        return Promise.resolve({ data: { status: { code: 200 } } });
      });
    });

    afterEach(() => {
      process.env.SUPPORT_EMAIL = supportEmail;
      delete process.env.PUBLIC_DOMAIN_RU;
      delete process.env.PUBLIC_DOMAIN_GLOBAL;
    });

    const ctaUrlFor = async (
      scope: 'ru' | 'global' | null,
      metadata: Record<string, unknown> = {},
    ): Promise<string> => {
      mockAxiosGet.mockImplementation(async (url: string) => {
        if (url.includes('/scope')) {
          if (scope === null) throw new Error('remnawave unreachable');
          return { data: { scope } };
        }
        // The real endpoint wraps fields as `{ metadata: {...} }`.
        if (url.includes('/metadata')) return { data: { metadata } };
        return { data: remnawaveUser };
      });

      await service.onPaymentSucceeded(makePaymentSucceededEvent());

      const sendCall = mockAxiosPost.mock.calls.find((call) =>
        String(call[0]).includes('mail.zoho.eu'),
      );
      return sendCall?.[1].content as string;
    };

    it("links to the RU domain for a user whose scope is 'ru'", async () => {
      expect(await ctaUrlFor('ru')).toContain('https://ru-jungle.example/profile/subscription');
    });

    it("links to the global domain for a user whose scope is 'global'", async () => {
      expect(await ctaUrlFor('global')).toContain('https://jungle-vpn.com/profile/subscription');
    });

    // The bug this change exists for: an RU customer whose panel squads say anything
    // other than "RU only" — an admin, an extra access squad, none at all — was sent
    // a "manage subscription" link to the global storefront they had never used.
    it("keeps an 'ru' user on the RU domain whatever their squads say", async () => {
      const html = await ctaUrlFor('ru');

      expect(html).toContain('https://ru-jungle.example');
      expect(html).not.toContain('jungle-vpn.com');
    });

    // PUBLIC_DOMAIN_RU holds every host the RU storefront answers on, and pasting
    // the raw value into a URL produced `https://a,b,c/profile/subscription` —
    // not a link any mail client will open.
    it('links to the first host when the domain variable lists several', async () => {
      process.env.PUBLIC_DOMAIN_RU = 'jungle.community,thejungle.pro,web.thejungle.pro';

      const html = await ctaUrlFor('ru');

      expect(html).toContain('https://jungle.community/profile/subscription');
      expect(html).not.toContain('web.thejungle.pro');
    });

    it('links to the global domain for a \'global\' user whose lang is "ru"', async () => {
      const html = await ctaUrlFor('global', { lang: 'ru' });

      expect(html).toContain('https://jungle-vpn.com');
      expect(html).not.toContain('ru-jungle.example');
    });

    // A scope that cannot be read must not silently reroute the payer, but the mail
    // still needs a working link: global serves every user.
    it('falls back to the global domain when the scope cannot be read', async () => {
      expect(await ctaUrlFor(null)).toContain('https://jungle-vpn.com/profile/subscription');
    });
  });
});
