import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  DeleteUserHwidDeviceCommand,
  GetUserByIdResponseDto,
  GetUserHwidDevicesCommand,
  GetUserMetadataResponseDto,
  UpdateUserResponseDto,
} from '@workspace/types';
import { AnyCredentialGuard, type AnyCredentialRequest } from '../auth/any-credential.guard';
import { AuthenticatedUserId } from '../auth/authenticated-user.decorator';
import type { AuthenticatedRequest } from '../auth/client-user.guard';
import { ClientUserGuard } from '../auth/client-user.guard';
import { HwidService } from '../hwid/hwid.service';
import { assertTelegramMayClaim, emailInUse } from './email-ownership';
import { UserService } from './user.service';

/**
 * Client-facing routes for the authenticated user's own resources.
 * All handlers derive the user UUID from the validated credential —
 * no UUID is accepted from route params or request body.
 *
 * Must be registered BEFORE UserController so literal `/users/me` is
 * matched before the parameterised `/users/:uuid` route.
 *
 * Guard split:
 *   GET /users/me          → AnyCredentialGuard: credential-valid is enough; returns null
 *                            for new users so the frontend can redirect to onboarding.
 *   All other endpoints    → ClientUserGuard: user must already exist in the DB.
 */
@Controller('users/me')
export class MeController {
  constructor(
    private readonly userService: UserService,
    private readonly hwidService: HwidService,
  ) {}

  @Get()
  @UseGuards(AnyCredentialGuard)
  async getMe(@Req() req: AnyCredentialRequest): Promise<GetUserByIdResponseDto | null> {
    if (req.authenticatedTelegramId != null) {
      const users = await this.userService.getUserByTgId(req.authenticatedTelegramId);
      const user = Array.isArray(users) ? users[0] : users;
      return user ?? null;
    }

    if (req.authenticatedEmail) {
      const users = await this.userService.getUserByEmail(req.authenticatedEmail);
      const user = Array.isArray(users) ? users[0] : users;
      return user ?? null;
    }

    return null;
  }

  @Patch()
  @UseGuards(ClientUserGuard)
  async updateMe(
    @AuthenticatedUserId() userId: number,
    @Body() body: Record<string, unknown>,
  ): Promise<UpdateUserResponseDto | null> {
    return this.userService.updateUser({ ...body, id: userId });
  }

  @Get('metadata')
  @UseGuards(ClientUserGuard)
  async getMetadata(
    @AuthenticatedUserId() userId: number,
  ): Promise<GetUserMetadataResponseDto | null> {
    return this.userService.getUserMetadata(userId);
  }

  @Get('referral-code')
  @UseGuards(ClientUserGuard)
  async getReferralCode(
    @AuthenticatedUserId() userId: number,
  ): Promise<{ referralCode: string | null }> {
    return { referralCode: this.userService.referralCodeFor(userId) };
  }

  @Put('metadata')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ClientUserGuard)
  async upsertMetadata(
    @AuthenticatedUserId() userId: number,
    @Body() body: { metadata: Record<string, unknown> },
  ): Promise<void> {
    return this.userService.upsertUserMetadata(userId, body.metadata);
  }

  @Get('telegram-photo')
  @UseGuards(ClientUserGuard)
  async getTelegramPhoto(
    @AuthenticatedUserId() userId: number,
  ): Promise<{ photoUrl: string | null }> {
    const user = await this.userService.getUserById(userId);
    const telegramId = (user as unknown as { telegramId?: string | number } | null)?.telegramId;
    if (!telegramId) return { photoUrl: null };
    return this.userService.getTelegramPhotoUrl(String(telegramId));
  }

  @Get('devices')
  @UseGuards(ClientUserGuard)
  async getDevices(
    @AuthenticatedUserId() userId: number,
  ): Promise<GetUserHwidDevicesCommand.Response['response'] | null> {
    return this.hwidService.getUserDevices(userId);
  }

  @Delete('devices/:hwid')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ClientUserGuard)
  async deleteDevice(
    @AuthenticatedUserId() userId: number,
    @Param('hwid') hwid: string,
  ): Promise<DeleteUserHwidDeviceCommand.Response['response'] | null> {
    return this.hwidService.deleteUserDevice(userId, hwid);
  }

  /**
   * Link an email address to the authenticated user.
   *
   * If a different account already owns the provided email, this endpoint
   * links the authenticated Telegram identity to that account and returns it
   * (the active account changes) — only when that account has no other Telegram
   * id and a login token in Authorization proves the caller owns the email.
   * Anything else is a 409. An unused email is saved on the current account.
   */
  @Post('link-email')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ClientUserGuard)
  async linkEmail(
    @AuthenticatedUserId() userId: number,
    @Body() body: { email: string },
    @Req() req: AuthenticatedRequest,
  ): Promise<UpdateUserResponseDto | null> {
    const telegramId = req.authenticatedTelegramId;

    const emailUsers = await this.userService.getUserByEmail(body.email);
    const emailUser = emailUsers?.[0] ?? null;

    if (emailUser && emailUser.id !== userId) {
      if (!telegramId) throw emailInUse();
      assertTelegramMayClaim(emailUser, {
        email: body.email,
        telegramId,
        verifiedEmail: req.verifiedEmail,
      });
      return this.userService.updateUser({ id: emailUser.id, telegramId });
    }

    return this.userService.updateUser({ id: userId, email: body.email });
  }
}
