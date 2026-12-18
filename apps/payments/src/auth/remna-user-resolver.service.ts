import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  apiRoutes,
  type CreateUserResponseDto,
  GetUserByIdResponseDto,
  type StreamedUserDto,
} from '@workspace/types';
import axios, { type AxiosInstance } from 'axios';

@Injectable()
export class RemnaUserResolverService {
  private readonly logger = new Logger(RemnaUserResolverService.name);
  private readonly http: AxiosInstance;

  constructor(readonly config: ConfigService) {
    const baseURL = config.getOrThrow<string>('REMNAWAVE_URL');
    const secret = config.getOrThrow<string>('INTER_SERVICE_SECRET');

    this.http = axios.create({
      baseURL,
      headers: { 'x-service-secret': secret },
      timeout: 5_000,
    });
  }

  async resolveByTelegramId(telegramId: number): Promise<number> {
    try {
      const { data } = await this.http.get<StreamedUserDto[]>(
        apiRoutes.remnawave.userByTelegramId(telegramId),
      );

      const userId = data?.[0]?.id;
      if (userId == null) throw new Error('empty user id');
      return userId;
    } catch (err) {
      this.logger.warn(`Failed to resolve user for telegramId=${telegramId}: ${String(err)}`);
      throw new UnauthorizedException('User not found');
    }
  }

  /**
   * Find-or-create the remnawave user for an email, for callers that have no
   * authenticated identity (the public checkout page). Reuses the same
   * inter-service routes the TMA/web connect flow goes through.
   *
   * A failed lookup falls through to create rather than aborting: the panel
   * being briefly unreachable should not drop a sale, and creating a duplicate
   * is recoverable where a lost checkout is not.
   */
  async resolveOrCreate(
    userId: string | undefined,
    email: string | undefined,
    options: { referralCode?: string; origin?: string | null; telegramId?: number | null } = {},
  ): Promise<number> {
    const { telegramId } = options;
    const existingUserId = userId
      ? await this.findById(Number(userId))
      : ((telegramId ? await this.findByTelegramId(telegramId) : null) ??
        (email ? await this.findByEmail(email) : null));

    if (existingUserId != null) return existingUserId;

    const { data } = await this.http.post<CreateUserResponseDto>(
      apiRoutes.remnawave.users,
      {
        email,
        referralCode: options.referralCode,
        ...(telegramId ? { telegramId, trial: false } : {}),
      },
      { headers: options.origin ? { origin: options.origin } : {} },
    );

    if (data?.id == null) {
      this.logger.error(`Create returned no user id for email=${email}`);
      throw new Error(`Failed to create user for ${email}`);
    }

    return data.id;
  }

  async findByEmail(email: string): Promise<number | null> {
    try {
      const { data } = await this.http.get<StreamedUserDto[] | null>(
        apiRoutes.remnawave.userByEmail(email),
      );
      return data?.[0]?.id ?? null;
    } catch (err) {
      this.logger.warn(`Lookup failed for email=${email}, creating instead: ${String(err)}`);
      return null;
    }
  }

  private async findByTelegramId(telegramId: number): Promise<number | null> {
    try {
      const { data } = await this.http.get<StreamedUserDto[] | null>(
        apiRoutes.remnawave.userByTelegramId(telegramId),
      );
      return data?.[0]?.id ?? null;
    } catch (err) {
      this.logger.warn(
        `Lookup failed for telegramId=${telegramId}, creating instead: ${String(err)}`,
      );
      return null;
    }
  }

  async findById(id: number): Promise<number | null> {
    try {
      const { data } = await this.http.get<GetUserByIdResponseDto | null>(
        apiRoutes.remnawave.userById(id),
      );
      return data?.id ?? null;
    } catch (err) {
      this.logger.warn(`Lookup failed for id=${id}, creating instead: ${String(err)}`);
      return null;
    }
  }

  /** When the user's access ends; null when the panel has no such user. A failed lookup throws. */
  async getExpiry(id: number): Promise<Date | null> {
    const { data } = await this.http.get<GetUserByIdResponseDto | null>(
      apiRoutes.remnawave.userById(id),
    );
    return data ? new Date(data.expireAt) : null;
  }

  async resolveByEmail(email: string): Promise<number> {
    try {
      const { data } = await this.http.get<StreamedUserDto[]>(
        apiRoutes.remnawave.userByEmail(email),
      );

      const userId = data?.[0]?.id;
      if (userId == null) throw new Error('empty user id');
      return userId;
    } catch (err) {
      this.logger.warn(`Failed to resolve user for email=${email}: ${String(err)}`);
      throw new UnauthorizedException('User not found');
    }
  }
}
