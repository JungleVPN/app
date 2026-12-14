import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import type { AdminPaymentDto } from '@workspace/types';
import { AuthenticatedUserId } from '../auth/authenticated-user.decorator';
import { ClientUserGuard } from '../auth/client-user.guard';
import { InterServiceGuard } from '../guards/inter-service.guard';
import { AdminService } from './admin.service';

@Controller()
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /**
   * Inter-service only: returns whether userId has at least one settled
   * subscription payment on record. Guards by shared service secret so no
   * client JWT is required.
   */
  @Get('internal/has-ever-paid')
  @UseGuards(InterServiceGuard)
  async hasEverPaid(@Query('userId') userId: string): Promise<{ result: boolean }> {
    const parsed = Number(userId);
    if (!userId?.trim() || !Number.isInteger(parsed)) {
      throw new BadRequestException('userId is required and must be an integer');
    }
    return { result: await this.adminService.hasEverPaid(parsed) };
  }

  /**
   * Inter-service only: every user id with a settled subscription payment.
   * The broadcast audience uses it to tell trial users from paying ones.
   */
  @Get('internal/paid-user-ids')
  @UseGuards(InterServiceGuard)
  async paidUserIds(): Promise<{ result: number[] }> {
    return { result: await this.adminService.paidUserIds() };
  }

  /**
   * Returns the authenticated user's own payment history across all providers.
   * userId is derived from the validated credential — never from client input.
   */
  @Get('my-transactions')
  @UseGuards(ClientUserGuard)
  getMyTransactions(@AuthenticatedUserId() userId: number): Promise<AdminPaymentDto[]> {
    return this.adminService.search(String(userId));
  }

  /**
   * Cross-user payment search — admin only.
   * Identity is validated via credential; the caller must be in ADMINS.
   * Replaces the old X-Admin-Id header approach which was trivially forgeable.
   */
  @Get('search')
  @UseGuards(ClientUserGuard)
  searchPayments(@Query('q') q: string): Promise<AdminPaymentDto[]> {
    if (!q?.trim()) throw new BadRequestException('Query parameter "q" is required');
    return this.adminService.search(q.trim());
  }
}
