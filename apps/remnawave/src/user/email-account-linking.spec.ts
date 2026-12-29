import 'reflect-metadata';
import { createHmac, generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { describe, expect, it } from 'vitest';
import { AnyCredentialGuard, type AnyCredentialRequest } from '../auth/any-credential.guard';
import { type AuthenticatedRequest, ClientUserGuard } from '../auth/client-user.guard';
import type { HwidService } from '../hwid/hwid.service';
import type { ChannelGateService } from './channel-gate.service';
import { ConnectController } from './connect.controller';
import { MeController } from './me.controller';
import type { UserService } from './user.service';

type Account = { id: number; email: string | null; telegramId: number | null };
type AccountPatch = Partial<Account> & { id: number };

/** A channel gate that lets everyone through; it has its own spec. */
const openGate = {
  requirementFor: async () => ({ required: false }),
} as unknown as ChannelGateService;

const BOT_TOKEN = '123456:test-bot-token-for-email-linking';
const supabaseKeys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const strangerKeys = generateKeyPairSync('ec', { namedCurve: 'P-256' });

const config = new ConfigService({
  TELEGRAM_BOT_TOKEN: BOT_TOKEN,
  SUPABASE_JWT_PUBLIC_KEY: JSON.stringify(supabaseKeys.publicKey.export({ format: 'jwk' })),
});

const VICTIM_EMAIL = 'victim@example.com';
const ATTACKER_TG = 222;
const VICTIM_TG = 111;

const initDataFor = (telegramId: number): string => {
  const params = {
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: telegramId }),
  };
  const dataCheckString = Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n');
  const secretKey = createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const hash = createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  return new URLSearchParams({ ...params, hash }).toString();
};

const base64url = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const loginTokenFor = (email: string, key: KeyObject = supabaseKeys.privateKey): string => {
  const header = base64url({ alg: 'ES256', typ: 'JWT' });
  const payload = base64url({
    sub: `supabase-${email}`,
    email,
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  const signature = sign('sha256', Buffer.from(`${header}.${payload}`), {
    key,
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  return `${header}.${payload}.${signature}`;
};

const createPanel = (seed: Account[]) => {
  const accounts = new Map(seed.map((account) => [account.id, account]));
  const matching = (match: (account: Account) => boolean) => {
    const found = [...accounts.values()].filter(match);
    return found.length > 0 ? found : null;
  };

  const userService = {
    getUserByEmail: async (email: string) => matching((account) => account.email === email),
    getUserByTgId: async (telegramId: number) =>
      matching((account) => account.telegramId === telegramId),
    updateUser: async ({ id, ...patch }: AccountPatch) => {
      const current = accounts.get(id);
      if (!current) throw new Error(`no account ${id}`);
      const updated = { ...current, ...patch };
      accounts.set(id, updated);
      return updated;
    },
    createUser: async ({ email, telegramId }: Partial<Account>) => {
      const created = {
        id: accounts.size + 1,
        email: email ?? null,
        telegramId: telegramId ?? null,
      };
      accounts.set(created.id, created);
      return created;
    },
  };

  return {
    userService: userService as unknown as UserService,
    account: (id: number) => accounts.get(id),
  };
};

type Panel = ReturnType<typeof createPanel>;
type Outcome = { status: number; body: unknown };

const outcomeOf = async (request: () => Promise<unknown>): Promise<Outcome> => {
  try {
    return { status: 200, body: await request() };
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), body: error.getResponse() };
    }
    throw error;
  }
};

const headersFor = ({
  telegramId,
  loginToken,
}: {
  telegramId?: number;
  loginToken?: string;
}): Record<string, string> => ({
  ...(telegramId !== undefined && { 'x-telegram-init-data': initDataFor(telegramId) }),
  ...(loginToken !== undefined && { authorization: `Bearer ${loginToken}` }),
});

const connectEmail = (
  panel: Panel,
  { email, telegramId, loginToken }: { email: string; telegramId: number; loginToken?: string },
): Promise<Outcome> =>
  outcomeOf(async () => {
    const req: AnyCredentialRequest = { headers: headersFor({ telegramId, loginToken }) };
    new AnyCredentialGuard(config).canActivate(new ExecutionContextHost([req]));
    return new ConnectController(panel.userService, openGate).connectEmail(req, { email });
  });

const linkEmail = (
  panel: Panel,
  { email, telegramId, loginToken }: { email: string; telegramId?: number; loginToken?: string },
): Promise<Outcome> =>
  outcomeOf(async () => {
    const req: AuthenticatedRequest = {
      authenticatedUserId: 0,
      headers: headersFor({ telegramId, loginToken }),
    };
    const allowed = await new ClientUserGuard(config, panel.userService).canActivate(
      new ExecutionContextHost([req]),
    );
    if (!allowed) return Promise.reject(new HttpException('Forbidden', 403));
    const me = new MeController(panel.userService, {} as HwidService);
    return me.linkEmail(req.authenticatedUserId, { email }, req);
  });

describe('POST /users/connect/email from the mini app', () => {
  it('refuses to hand over an account whose email is linked to another Telegram id', async () => {
    const panel = createPanel([{ id: 1, email: VICTIM_EMAIL, telegramId: VICTIM_TG }]);

    const outcome = await connectEmail(panel, { email: VICTIM_EMAIL, telegramId: ATTACKER_TG });

    expect(outcome).toEqual({
      status: 409,
      body: expect.objectContaining({ code: 'email_linked_to_other_telegram' }),
    });
    expect(panel.account(1)).toEqual({ id: 1, email: VICTIM_EMAIL, telegramId: VICTIM_TG });
  });

  it('refuses to put another account’s email on the caller’s own account', async () => {
    const panel = createPanel([
      { id: 1, email: VICTIM_EMAIL, telegramId: VICTIM_TG },
      { id: 2, email: null, telegramId: ATTACKER_TG },
    ]);

    const outcome = await connectEmail(panel, { email: VICTIM_EMAIL, telegramId: ATTACKER_TG });

    expect(outcome.status).toBe(409);
    expect(panel.account(2)).toEqual({ id: 2, email: null, telegramId: ATTACKER_TG });
  });

  it('refuses to link a web account to Telegram without proof the caller owns the email', async () => {
    const panel = createPanel([{ id: 1, email: VICTIM_EMAIL, telegramId: null }]);

    const outcome = await connectEmail(panel, { email: VICTIM_EMAIL, telegramId: ATTACKER_TG });

    expect(outcome).toEqual({
      status: 409,
      body: expect.objectContaining({ code: 'email_verification_required' }),
    });
    expect(panel.account(1)?.telegramId).toBeNull();
  });

  it('does not accept a login token for a different email as proof', async () => {
    const panel = createPanel([{ id: 1, email: VICTIM_EMAIL, telegramId: null }]);

    const outcome = await connectEmail(panel, {
      email: VICTIM_EMAIL,
      telegramId: ATTACKER_TG,
      loginToken: loginTokenFor('attacker@example.com'),
    });

    expect(outcome).toEqual({
      status: 409,
      body: expect.objectContaining({ code: 'email_verification_required' }),
    });
    expect(panel.account(1)?.telegramId).toBeNull();
  });

  it('rejects a forged login token', async () => {
    const panel = createPanel([{ id: 1, email: VICTIM_EMAIL, telegramId: null }]);

    const outcome = await connectEmail(panel, {
      email: VICTIM_EMAIL,
      telegramId: ATTACKER_TG,
      loginToken: loginTokenFor(VICTIM_EMAIL, strangerKeys.privateKey),
    });

    expect(outcome.status).toBe(401);
    expect(panel.account(1)?.telegramId).toBeNull();
  });

  it('links a web account to Telegram when the caller proves the email with a login token', async () => {
    const panel = createPanel([{ id: 1, email: VICTIM_EMAIL, telegramId: null }]);

    const outcome = await connectEmail(panel, {
      email: VICTIM_EMAIL,
      telegramId: ATTACKER_TG,
      loginToken: loginTokenFor(VICTIM_EMAIL),
    });

    expect(outcome).toEqual({
      status: 200,
      body: expect.objectContaining({ id: 1, telegramId: ATTACKER_TG }),
    });
    expect(panel.account(1)?.telegramId).toBe(ATTACKER_TG);
  });

  it('accepts a login token whose email differs only in letter case', async () => {
    const panel = createPanel([{ id: 1, email: VICTIM_EMAIL, telegramId: null }]);

    const outcome = await connectEmail(panel, {
      email: VICTIM_EMAIL,
      telegramId: ATTACKER_TG,
      loginToken: loginTokenFor('Victim@Example.com'),
    });

    expect(outcome.status).toBe(200);
    expect(panel.account(1)?.telegramId).toBe(ATTACKER_TG);
  });

  it('returns the account when its email is already linked to the same Telegram id', async () => {
    const panel = createPanel([{ id: 1, email: VICTIM_EMAIL, telegramId: VICTIM_TG }]);

    const outcome = await connectEmail(panel, { email: VICTIM_EMAIL, telegramId: VICTIM_TG });

    expect(outcome).toEqual({ status: 200, body: expect.objectContaining({ id: 1 }) });
  });

  it('saves an unused email on the caller’s own account', async () => {
    const panel = createPanel([{ id: 2, email: null, telegramId: ATTACKER_TG }]);

    const outcome = await connectEmail(panel, {
      email: 'new@example.com',
      telegramId: ATTACKER_TG,
    });

    expect(outcome.status).toBe(200);
    expect(panel.account(2)?.email).toBe('new@example.com');
  });

  it('creates an account without an email the first time a Telegram user opens the mini app', async () => {
    const panel = createPanel([]);

    const outcome = await connectEmail(panel, { email: '', telegramId: ATTACKER_TG });

    expect(outcome).toEqual({
      status: 200,
      body: { id: 1, email: null, telegramId: ATTACKER_TG },
    });
  });

  it('returns the Telegram user’s existing account instead of creating a second one', async () => {
    const panel = createPanel([{ id: 2, email: null, telegramId: ATTACKER_TG }]);

    const outcome = await connectEmail(panel, { email: '', telegramId: ATTACKER_TG });

    expect(outcome).toEqual({
      status: 200,
      body: { id: 2, email: null, telegramId: ATTACKER_TG },
    });
    expect(panel.account(3)).toBeUndefined();
  });

  it('creates an account when neither the email nor the Telegram id is known', async () => {
    const panel = createPanel([]);

    const outcome = await connectEmail(panel, {
      email: 'new@example.com',
      telegramId: ATTACKER_TG,
    });

    expect(outcome).toEqual({
      status: 200,
      body: { id: 1, email: 'new@example.com', telegramId: ATTACKER_TG },
    });
  });
});

describe('POST /users/me/link-email', () => {
  const withCaller = (owner: Account) =>
    createPanel([owner, { id: 2, email: null, telegramId: ATTACKER_TG }]);

  it('refuses to link the caller to an account whose email is linked to another Telegram id', async () => {
    const panel = withCaller({ id: 1, email: VICTIM_EMAIL, telegramId: VICTIM_TG });

    const outcome = await linkEmail(panel, { email: VICTIM_EMAIL, telegramId: ATTACKER_TG });

    expect(outcome).toEqual({
      status: 409,
      body: expect.objectContaining({ code: 'email_linked_to_other_telegram' }),
    });
    expect(panel.account(1)).toEqual({ id: 1, email: VICTIM_EMAIL, telegramId: VICTIM_TG });
    expect(panel.account(2)?.email).toBeNull();
  });

  it('refuses to link a web account without proof the caller owns the email', async () => {
    const panel = withCaller({ id: 1, email: VICTIM_EMAIL, telegramId: null });

    const outcome = await linkEmail(panel, { email: VICTIM_EMAIL, telegramId: ATTACKER_TG });

    expect(outcome).toEqual({
      status: 409,
      body: expect.objectContaining({ code: 'email_verification_required' }),
    });
    expect(panel.account(1)?.telegramId).toBeNull();
    expect(panel.account(2)?.email).toBeNull();
  });

  it('rejects a forged login token', async () => {
    const panel = withCaller({ id: 1, email: VICTIM_EMAIL, telegramId: null });

    const outcome = await linkEmail(panel, {
      email: VICTIM_EMAIL,
      telegramId: ATTACKER_TG,
      loginToken: loginTokenFor(VICTIM_EMAIL, strangerKeys.privateKey),
    });

    expect(outcome.status).toBe(401);
    expect(panel.account(1)?.telegramId).toBeNull();
  });

  it('links a web account when the caller proves the email with a login token', async () => {
    const panel = withCaller({ id: 1, email: VICTIM_EMAIL, telegramId: null });

    const outcome = await linkEmail(panel, {
      email: VICTIM_EMAIL,
      telegramId: ATTACKER_TG,
      loginToken: loginTokenFor(VICTIM_EMAIL),
    });

    expect(outcome).toEqual({
      status: 200,
      body: expect.objectContaining({ id: 1, telegramId: ATTACKER_TG }),
    });
    expect(panel.account(1)?.telegramId).toBe(ATTACKER_TG);
  });

  it('saves an unused email on the caller’s own account', async () => {
    const panel = withCaller({ id: 1, email: VICTIM_EMAIL, telegramId: VICTIM_TG });

    const outcome = await linkEmail(panel, { email: 'new@example.com', telegramId: ATTACKER_TG });

    expect(outcome.status).toBe(200);
    expect(panel.account(2)?.email).toBe('new@example.com');
  });

  it('refuses to put another account’s email on a web caller’s account', async () => {
    const panel = createPanel([
      { id: 1, email: VICTIM_EMAIL, telegramId: null },
      { id: 3, email: 'web@example.com', telegramId: null },
    ]);

    const outcome = await linkEmail(panel, {
      email: VICTIM_EMAIL,
      loginToken: loginTokenFor('web@example.com'),
    });

    expect(outcome).toEqual({
      status: 409,
      body: expect.objectContaining({ code: 'email_in_use' }),
    });
    expect(panel.account(3)?.email).toBe('web@example.com');
  });
});
