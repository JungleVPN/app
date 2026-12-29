import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  ChannelSubscriptionDto,
  CreateUserResponseDto,
  UpdateUserResponseDto,
} from '@workspace/types';
import { AnyCredentialGuard, type AnyCredentialRequest } from '../auth/any-credential.guard';
import { ChannelGateService } from './channel-gate.service';
import { assertTelegramMayClaim } from './email-ownership';
import { UserService } from './user.service';

/**
 * Handles the initial user registration/linking flow for both TMA and web clients.
 * Uses AnyCredentialGuard (validates signature without requiring user existence)
 * so new users can create their remnawave account on first access.
 */
@Controller('users/connect')
export class ConnectController {
  constructor(
    private readonly userService: UserService,
    private readonly channelGate: ChannelGateService,
  ) {}

  /**
   * Whether a newcomer still has to join the channel. Asked before the account
   * is created; `POST email` enforces the same answer.
   */
  @Get('channel')
  @UseGuards(AnyCredentialGuard)
  async getChannelSubscription(@Req() req: AnyCredentialRequest): Promise<ChannelSubscriptionDto> {
    const { authenticatedTelegramId: telegramId } = req;
    if (!telegramId) return { required: false };
    return this.channelGate.requirementFor(telegramId);
  }

  /**
   * Find-or-create the remnawave user for an authenticated client.
   *
   * TMA (X-Telegram-Init-Data):
   *   1. Find by body.email — if found, link telegramId to it and return it, but only
   *      when it has no other Telegram id and a login token in Authorization proves
   *      the caller owns the email (409 otherwise).
   *   2. Find by telegramId — if found, save email on it and return it.
   *   3. Neither found — create a new account with both identifiers. A trial signup
   *      must have joined the channel first (403 `channel_subscription_required`).
   *
   * Web (Authorization: Bearer <jwt>):
   *   Email comes from the verified JWT (client-supplied email is ignored).
   *   1. Find by JWT email — return if found.
   *   2. Not found — create a new account with the JWT email.
   */
  @Post('email')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AnyCredentialGuard)
  async connectEmail(
    @Req() req: AnyCredentialRequest,
    @Body() body: { email?: string; referralCode?: string },
  ): Promise<CreateUserResponseDto | UpdateUserResponseDto | null> {
    const {
      authenticatedTelegramId: telegramId,
      authenticatedEmail: jwtEmail,
      verifiedEmail,
    } = req;
    const origin = this.header(req, 'origin');

    if (jwtEmail) {
      return this.handleWebConnect({ email: jwtEmail, referralCode: body.referralCode, origin });
    }

    if (telegramId) {
      const email = body.email ?? '';
      return this.handleTelegramConnect({
        telegramId,
        email,
        referralCode: body.referralCode,
        verifiedEmail,
      });
    }

    return null;
  }

  private header(req: AnyCredentialRequest, name: string): string | undefined {
    const val = req.headers[name];
    return Array.isArray(val) ? val[0] : val;
  }

  private async handleWebConnect({
    email,
    referralCode,
    origin,
  }: {
    email: string;
    referralCode?: string;
    origin?: string;
  }): Promise<CreateUserResponseDto | UpdateUserResponseDto | null> {
    const emailUsers = await this.userService.getUserByEmail(email);
    const user = this.first(emailUsers);
    if (user) return user;

    return this.userService.createUser({ email, referralCode, origin });
  }

  private async handleTelegramConnect({
    telegramId,
    email,
    referralCode,
    verifiedEmail,
  }: {
    telegramId: number;
    email: string;
    referralCode?: string;
    verifiedEmail?: string;
  }): Promise<CreateUserResponseDto | UpdateUserResponseDto | null> {
    if (email) {
      const emailUsers = await this.userService.getUserByEmail(email);
      const emailUser = this.first(emailUsers);
      if (emailUser) {
        assertTelegramMayClaim(emailUser, { email, telegramId, verifiedEmail });
        return this.userService.updateUser({ id: emailUser.id, telegramId, email });
      }
    }

    const tgUsers = await this.userService.getUserByTgId(telegramId);
    const tgUser = this.first(tgUsers);
    if (tgUser) {
      return email ? this.userService.updateUser({ id: tgUser.id, email }) : tgUser;
    }

    const { required } = await this.channelGate.requirementFor(telegramId);
    if (required) throw new ForbiddenException('channel_subscription_required');

    return this.userService.createUser({
      email: email || undefined,
      telegramId,
      referralCode,
    });
  }

  private first<T>(result: T | T[] | null): T | null {
    if (!result) return null;
    return Array.isArray(result) ? (result[0] ?? null) : result;
  }
}
