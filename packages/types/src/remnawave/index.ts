export type { TRemnawaveWebhookUserEvent as RemnawebhookPayload } from '@remnawave/backend-contract';
export {
  CreateUserCommand,
  DeleteAllUserHwidDevicesCommand,
  DeleteUserCommand,
  DeleteUserHwidDeviceCommand,
  EVENTS as REMNAWAVE_EVENTS,
  EVENTS_SCOPES as REMNAWAVE_EVENTS_SCOPES,
  GetNodesCommand,
  GetSubpageConfigByShortUuidCommand,
  GetSubpageConfigCommand,
  GetSubscriptionInfoByShortUuidCommand,
  GetUserByIdCommand,
  GetUserHwidDevicesCommand,
  GetUserMetadataCommand,
  GetUsersCommand,
  GetUsersStreamCommand,
  ResolveUserCommand,
  RevokeUserSubscriptionCommand,
  type TRemnawaveWebhookEvent,
  UpdateUserCommand,
  UpsertUserMetadataCommand,
} from '@remnawave/backend-contract';

export {
  SubscriptionPageRawConfigSchema,
  type TSubscriptionPageAppConfig,
  type TSubscriptionPageBlockConfig,
  type TSubscriptionPageButtonConfig,
  type TSubscriptionPageLanguageCode,
  type TSubscriptionPageLocalizedText,
  type TSubscriptionPagePlatformKey,
  type TSubscriptionPageRawConfig,
} from '@remnawave/subscription-page-types';

import {
  CreateUserCommand,
  GetUserByIdCommand,
  GetUserHwidDevicesCommand,
  GetUserMetadataCommand,
  GetUsersStreamCommand,
  UpdateUserCommand,
} from '@remnawave/backend-contract';

/**
 * Remnawave panel user identifier.
 *
 * Panel v3 dropped the `uuid` field entirely: users are keyed by a numeric `id`,
 * with `shortUuid` retained only as the subscription-link identifier. Everything
 * in this monorepo that used to pass a v2 uuid string now passes a `RemnaUserId`.
 */
export type RemnaUserId = number;

export type CreateUserRequestDto = CreateUserCommand.RequestBody;
export type UpdateUserRequestDto = UpdateUserCommand.RequestBody;

export type UserDto = CreateUserCommand.Response['response'];

export type GetUserByIdResponseDto = GetUserByIdCommand.Response['response'];
export type CreateUserResponseDto = CreateUserCommand.Response['response'];
export type UpdateUserResponseDto = UpdateUserCommand.Response['response'];
export type HwidDeviceDto = GetUserHwidDevicesCommand.Response['response']['devices'][number];
export type GetUserMetadataResponseDto = GetUserMetadataCommand.Response['response'];

/**
 * `/api/users/stream` replaced the removed by-telegram-id / by-email / by-tag
 * lookup endpoints in panel v3. It is the only remaining way to find a user by
 * a platform identity rather than by panel id.
 */
export type GetUsersStreamQuery = GetUsersStreamCommand.RequestQuery;
export type GetUsersStreamResponseDto = GetUsersStreamCommand.Response['response'];
export type StreamedUserDto = GetUsersStreamResponseDto['users'][number];

/**
 * Whether the caller's traffic is exiting through one of our nodes.
 *
 * `protected: null` means the answer is genuinely unknown — the node list was
 * unreachable, or the caller's address could not be read. Callers must render
 * that as "unknown", never as "not protected": the latter tells a connected
 * customer they are exposed whenever the panel has a bad minute.
 */
export type IpStatusDto = {
  ip: string | null;
  countryCode: string | null;
  city: string | null;
  isp: string | null;
  latitude: number | null;
  longitude: number | null;
  protected: boolean | null;
};

/**
 * One node as the public Stats block sees it — deliberately nothing more.
 * `uptime` is in seconds, memory in bytes, and `cpuLoad` is the one-minute
 * load average per core (1 = every core busy; it can exceed 1). All four are
 * `null` until the node has reported its system stats to the panel.
 */
export type NodeStatDto = {
  name: string;
  isConnected: boolean;
  countryCode: string;
  uptime: number | null;
  memoryUsed: number | null;
  memoryTotal: number | null;
  cpuLoad: number | null;
};

export const EMAIL_VERIFICATION_REQUIRED_CODE = 'email_verification_required';
export const EMAIL_LINKED_TO_OTHER_TELEGRAM_CODE = 'email_linked_to_other_telegram';
export const EMAIL_IN_USE_CODE = 'email_in_use';
export * from './channel-subscription';
