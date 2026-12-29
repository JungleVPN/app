/**
 * The mandatory channel subscription: a new Telegram signup that gets a free
 * trial must join the channel before the account is created.
 */
import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnyCredentialRequest } from '../auth/any-credential.guard';
import { ChannelGateService } from './channel-gate.service';
import { ConnectController } from './connect.controller';
import type { UserService } from './user.service';

const { getChatMember } = vi.hoisted(() => ({ getChatMember: vi.fn() }));

vi.mock('grammy', () => ({
  Api: class {
    getChatMember = getChatMember;
  },
}));

const CHANNEL_URL = 'https://t.me/in_the_jungle';
const TELEGRAM_ID = 555;
const NEW_USER = { id: 1 };
const REQUIRED = { required: true, channelUrl: CHANNEL_URL };
const NOT_REQUIRED = { required: false };

const setup = ({
  env = {},
  existing = null,
}: {
  env?: Record<string, string>;
  existing?: object | null;
} = {}) => {
  const createUser = vi.fn().mockResolvedValue(NEW_USER);
  const userService = {
    createUser,
    getUserByTgId: vi.fn().mockResolvedValue(existing && [existing]),
    getUserByEmail: vi.fn().mockResolvedValue(null),
  } as unknown as UserService;
  const config = new ConfigService({
    TELEGRAM_BOT_TOKEN: 'token',
    TELEGRAM_CHANNEL_URL: CHANNEL_URL,
    ...env,
  });
  const controller = new ConnectController(userService, new ChannelGateService(config));
  return { controller, createUser };
};

const telegramRequest = (): AnyCredentialRequest => ({
  authenticatedTelegramId: TELEGRAM_ID,
  headers: {},
});

const webRequest = (): AnyCredentialRequest => ({
  authenticatedEmail: 'web@test.com',
  headers: {},
});

describe('channel subscription before a trial account', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getChatMember.mockResolvedValue({ status: 'left' });
  });

  it('asks a trial newcomer outside the channel to join it', async () => {
    const { controller } = setup();

    await expect(controller.getChannelSubscription(telegramRequest())).resolves.toEqual(REQUIRED);
    expect(getChatMember).toHaveBeenCalledWith('@in_the_jungle', TELEGRAM_ID);
  });

  it('refuses to create the account until the channel is joined', async () => {
    const { controller, createUser } = setup();

    await expect(controller.connectEmail(telegramRequest(), {})).rejects.toMatchObject({
      status: 403,
      message: 'channel_subscription_required',
    });
    expect(createUser).not.toHaveBeenCalled();
  });

  it('treats a user removed from the channel as not subscribed', async () => {
    getChatMember.mockResolvedValue({ status: 'kicked' });
    const { controller } = setup();

    await expect(controller.getChannelSubscription(telegramRequest())).resolves.toEqual(REQUIRED);
  });

  it('treats a restricted user who is no longer in the channel as not subscribed', async () => {
    getChatMember.mockResolvedValue({ status: 'restricted', is_member: false });
    const { controller } = setup();

    await expect(controller.getChannelSubscription(telegramRequest())).resolves.toEqual(REQUIRED);
  });

  it.each([
    { status: 'member' },
    { status: 'administrator' },
    { status: 'creator' },
    { status: 'restricted', is_member: true },
  ])('creates the account of a subscriber with status $status', async (member) => {
    getChatMember.mockResolvedValue(member);
    const { controller, createUser } = setup();

    await expect(controller.getChannelSubscription(telegramRequest())).resolves.toEqual(
      NOT_REQUIRED,
    );
    await expect(controller.connectEmail(telegramRequest(), {})).resolves.toBe(NEW_USER);
    expect(createUser).toHaveBeenCalledTimes(1);
  });

  it('does not ask a pay-first newcomer, who gets no trial', async () => {
    const { controller, createUser } = setup({ env: { PUBLIC_PAY_FIRST_PERCENT: '100' } });

    await expect(controller.getChannelSubscription(telegramRequest())).resolves.toEqual(
      NOT_REQUIRED,
    );
    await controller.connectEmail(telegramRequest(), {});
    expect(createUser).toHaveBeenCalledTimes(1);
    expect(getChatMember).not.toHaveBeenCalled();
  });

  it('does not ask a user who already has an account', async () => {
    const existing = { id: 7 };
    const { controller } = setup({ existing });

    await expect(controller.connectEmail(telegramRequest(), {})).resolves.toBe(existing);
    expect(getChatMember).not.toHaveBeenCalled();
  });

  it('does not ask a web signup', async () => {
    const { controller, createUser } = setup();

    await expect(controller.getChannelSubscription(webRequest())).resolves.toEqual(NOT_REQUIRED);
    await controller.connectEmail(webRequest(), {});
    expect(createUser).toHaveBeenCalledTimes(1);
    expect(getChatMember).not.toHaveBeenCalled();
  });

  it('lets the user through when Telegram cannot answer', async () => {
    getChatMember.mockRejectedValue(new Error('member list is inaccessible'));
    const { controller, createUser } = setup();

    await expect(controller.getChannelSubscription(telegramRequest())).resolves.toEqual(
      NOT_REQUIRED,
    );
    await controller.connectEmail(telegramRequest(), {});
    expect(createUser).toHaveBeenCalledTimes(1);
  });

  it.each([
    '',
    'https://t.me/+AbCdEf123',
    'https://example.com/in_the_jungle',
    'https://t.me/in_the_jungle/42',
    'see https://t.me/in_the_jungle',
  ])(
    'asks nobody when the channel link is %j, which names no public channel',
    async (url) => {
      const { controller } = setup({ env: { TELEGRAM_CHANNEL_URL: url } });

      await expect(controller.getChannelSubscription(telegramRequest())).resolves.toEqual(
        NOT_REQUIRED,
      );
      expect(getChatMember).not.toHaveBeenCalled();
    },
  );
});
