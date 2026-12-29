import {
  apiRoutes,
  type ChannelSubscriptionDto,
  CreateUserRequestDto,
  CreateUserResponseDto,
  DeleteUserHwidDeviceCommand,
  GetSubpageConfigByShortUuidCommand,
  GetSubpageConfigCommand,
  GetSubscriptionInfoByShortUuidCommand,
  GetUserByIdResponseDto,
  GetUserHwidDevicesCommand,
  type IpStatusDto,
  type NodeStatDto,
  type StreamedUserDto,
  UpdateUserCommand,
  UpdateUserResponseDto,
} from '@workspace/types';
import type { ApiClient } from '../client';

export function createRemnawaveApi(client: ApiClient) {
  return {
    /**
     * Public and per-caller: the backend answers about whoever made the
     * request, so this takes no arguments and must not be cached.
     */
    async getIpStatus(signal?: AbortSignal): Promise<IpStatusDto> {
      return client.get<IpStatusDto>(apiRoutes.remnawave.ipStatus, { signal });
    },

    /** Public and the same for every visitor: live statistics for each server. */
    async getNodeStats(signal?: AbortSignal): Promise<NodeStatDto[]> {
      return client.get<NodeStatDto[]>(apiRoutes.remnawave.nodeStats, { signal });
    },

    async getUserByEmail(body: { email: string }): Promise<StreamedUserDto[] | null> {
      try {
        return await client.get<StreamedUserDto[]>(apiRoutes.remnawave.userByEmail(body.email));
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'status' in err && err.status === 404) {
          return null;
        }
        throw err;
      }
    },

    async getUserByTelegramId(telegramId: string): Promise<StreamedUserDto[] | null> {
      try {
        const data = await client.get<StreamedUserDto[]>(
          apiRoutes.remnawave.userByTelegramId(telegramId),
        );
        // Backend returns 200 with empty body when not found — treat as null.
        if (!data || data.length === 0) return null;
        return data;
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'status' in err && err.status === 404) {
          return null;
        }
        throw err;
      }
    },

    async createUser(
      params: Pick<CreateUserRequestDto, 'email' | 'telegramId'> & {
        inviterId?: number;
      },
    ): Promise<CreateUserResponseDto | null> {
      return client.post<CreateUserResponseDto>(apiRoutes.remnawave.users, {
        ...params,
        username: crypto.randomUUID().slice(0, 8),
      });
    },

    async getSubpageConfigByShortUuid(
      shortUuid: string,
    ): Promise<GetSubpageConfigByShortUuidCommand.Response['response'] | null> {
      return await client.get<GetSubpageConfigByShortUuidCommand.Response['response']>(
        apiRoutes.remnawave.subscriptionSubpageConfig(shortUuid),
      );
    },

    async getSubscriptionInfoByShortUuid(
      shortUuid: string,
    ): Promise<GetSubscriptionInfoByShortUuidCommand.Response['response'] | null> {
      return await client.get<GetSubscriptionInfoByShortUuidCommand.Response['response']>(
        apiRoutes.remnawave.subscriptionInfoByShortUuid(shortUuid),
      );
    },

    async getSubscriptionPageConfig(
      uuid: string,
    ): Promise<GetSubpageConfigCommand.Response['response'] | null> {
      return await client.get<GetSubpageConfigCommand.Response['response']>(
        apiRoutes.remnawave.subscriptionPageConfig(uuid),
      );
    },

    async updateUser(body: UpdateUserCommand.RequestBody): Promise<UpdateUserResponseDto | null> {
      return client.patch<UpdateUserResponseDto>(apiRoutes.remnawave.users, body);
    },

    async getUserDevices(
      userId: number,
    ): Promise<GetUserHwidDevicesCommand.Response['response'] | null> {
      try {
        return await client.get<GetUserHwidDevicesCommand.Response['response']>(
          apiRoutes.remnawave.userDevices(userId),
        );
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'status' in err && err.status === 404) {
          return null;
        }
        throw err;
      }
    },

    async getTelegramPhotoUrl(telegramId: string): Promise<{ photoUrl: string | null }> {
      try {
        return await client.get<{ photoUrl: string | null }>(
          apiRoutes.remnawave.telegramPhoto(telegramId),
        );
      } catch {
        return { photoUrl: null };
      }
    },

    async deleteUserDevice(
      userId: number,
      hwid: string,
    ): Promise<DeleteUserHwidDeviceCommand.Response['response'] | null> {
      return client.delete<DeleteUserHwidDeviceCommand.Response['response']>(
        apiRoutes.remnawave.userDevice(userId, hwid),
      );
    },

    async getUserMetadata(userId: number): Promise<Record<string, unknown> | null> {
      try {
        return await client.get<Record<string, unknown>>(apiRoutes.remnawave.userMetadata(userId));
      } catch {
        return null;
      }
    },

    async upsertUserMetadata(userId: number, metadata: Record<string, unknown>): Promise<void> {
      try {
        await client.put<void>(apiRoutes.remnawave.userMetadata(userId), { metadata });
      } catch {
        // best-effort; language preference loss is non-critical
      }
    },

    // ── client-facing "me" methods (no user id in path — derived from credential) ──

    async getMe(): Promise<GetUserByIdResponseDto | null> {
      try {
        return await client.get<GetUserByIdResponseDto>(apiRoutes.remnawave.me);
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'status' in err && err.status === 404) {
          return null;
        }
        throw err;
      }
    },

    async updateMe(
      body: Omit<UpdateUserCommand.RequestBody, 'id'>,
    ): Promise<UpdateUserResponseDto | null> {
      return client.patch<UpdateUserResponseDto>(apiRoutes.remnawave.me, body);
    },

    async getMyMetadata(): Promise<Record<string, unknown> | null> {
      try {
        const { metadata } = await client.get<{ metadata: Record<string, unknown> }>(
          apiRoutes.remnawave.meMetadata,
        );
        return metadata ?? null;
      } catch {
        return null;
      }
    },

    async upsertMyMetadata(metadata: Record<string, unknown>): Promise<void> {
      try {
        await client.put<void>(apiRoutes.remnawave.meMetadata, { metadata });
      } catch {
        // best-effort; language preference loss is non-critical
      }
    },

    async getMyReferralCode(): Promise<string | null> {
      const { referralCode } = await client.get<{ referralCode: string | null }>(
        apiRoutes.remnawave.meReferralCode,
      );
      return referralCode;
    },

    async getMyDevices(): Promise<GetUserHwidDevicesCommand.Response['response'] | null> {
      try {
        return await client.get<GetUserHwidDevicesCommand.Response['response']>(
          apiRoutes.remnawave.meDevices,
        );
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'status' in err && err.status === 404) {
          return null;
        }
        throw err;
      }
    },

    async deleteMyDevice(
      hwid: string,
    ): Promise<DeleteUserHwidDeviceCommand.Response['response'] | null> {
      return client.delete<DeleteUserHwidDeviceCommand.Response['response']>(
        apiRoutes.remnawave.meDevice(hwid),
      );
    },

    async getMyTelegramPhoto(): Promise<{ photoUrl: string | null }> {
      try {
        return await client.get<{ photoUrl: string | null }>(apiRoutes.remnawave.meTelegramPhoto);
      } catch {
        return { photoUrl: null };
      }
    },

    /**
     * Links an email to the authenticated user's account. If a different
     * account already owns the email, the backend answers 409 unless the
     * caller is Telegram and also proves the email with a login token; then
     * it links the Telegram identity to that account and returns it.
     */
    async linkEmail(email: string): Promise<UpdateUserResponseDto | null> {
      return client.post<UpdateUserResponseDto>(apiRoutes.remnawave.meLinkEmail, { email });
    },

    /** Whether a new TMA user has to join the channel before the account is created. */
    async getChannelSubscription(): Promise<ChannelSubscriptionDto> {
      return client.get<ChannelSubscriptionDto>(apiRoutes.remnawave.connectChannel);
    },

    /**
     * Find-or-create the remnawave user for a TMA user providing their email.
     * Replaces the old initUser() → updateUser/createUser chain on the
     * subscription page. Requires X-Telegram-Init-Data header.
     *
     * Linking the Telegram identity to an existing account also needs
     * `loginToken`, a Supabase session token for that email; without it the
     * backend answers 409 `email_verification_required`.
     */
    async connectEmail(
      email: string,
      { loginToken, ...options }: { referralCode?: string; loginToken?: string } = {},
    ): Promise<CreateUserResponseDto | UpdateUserResponseDto | null> {
      return client.post<CreateUserResponseDto>(
        apiRoutes.remnawave.connectEmail,
        { email, ...options },
        loginToken ? { headers: { Authorization: `Bearer ${loginToken}` } } : undefined,
      );
    },
  };
}
