import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type AdminPromoDto,
  type CreatePromoDto,
  type PublicPromosResponse,
  type UpdatePromoDto,
  type WelcomePromoResponse,
  scopeForOrigin,
  type ValidatePromoDto,
  type ValidatePromoResponse,
} from '@workspace/types';
import { AdminRoleGuard } from '../auth/admin-role.guard';
import { ClientUserGuard } from '../auth/client-user.guard';
import { PromoAdminService } from './promo-admin.service';
import { PromoService } from './promo.service';

/** `?featured=true|false` as a boolean; anything else means "don't filter". */
function parseFeatured(value: string | undefined): boolean | undefined {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}

@Controller('promo')
export class PromoController {
  constructor(
    private readonly promoService: PromoService,
    private readonly promoAdminService: PromoAdminService,
  ) {}

  /**
   * Usable promos of the caller's storefront; `?featured=true` narrows them to
   * the ones the checkout advertises. Public: the payer has no account yet, so
   * `Origin` picks the storefront (RU vs. global).
   */
  @Get()
  async list(
    @Query('featured') featured?: string,
    @Headers('origin') origin?: string,
  ): Promise<PublicPromosResponse> {
    const scope = scopeForOrigin(origin, process.env.PUBLIC_DOMAIN_RU);
    const featuredFilter = parseFeatured(featured);
    const promos = await this.promoService.listAvailable(
      featuredFilter === undefined ? { scope } : { scope, featured: featuredFilter },
    );
    return { promos };
  }

  /**
   * The welcome promo to advertise to a user who has not paid yet, whatever the
   * storefront; a paying `userId` gets none.
   */
  @Get('welcome')
  async welcome(@Query('userId') userId?: string): Promise<WelcomePromoResponse> {
    const parsedUserId = userId === undefined ? undefined : Number(userId);
    if (parsedUserId !== undefined && !Number.isInteger(parsedUserId)) {
      throw new BadRequestException('userId must be an integer');
    }

    const promo = await this.promoService.findWelcomePromo(
      parsedUserId === undefined ? {} : { userId: parsedUserId },
    );
    return { promo };
  }

  /**
   * Live validation for the payment page. Advisory only — the binding check
   * happens when the payment settles (PromoService.applyToMonths).
   */
  @Post('validate')
  validate(@Body() body: ValidatePromoDto): Promise<ValidatePromoResponse> {
    return this.promoService.validate(body);
  }

  /** Every promo with all its settings — admin only. */
  @Get('admin')
  @UseGuards(ClientUserGuard, AdminRoleGuard)
  listAll(): Promise<AdminPromoDto[]> {
    return this.promoAdminService.list();
  }

  @Post('admin')
  @UseGuards(ClientUserGuard, AdminRoleGuard)
  create(@Body() body: CreatePromoDto): Promise<AdminPromoDto> {
    return this.promoAdminService.create(body);
  }

  @Patch('admin/:code')
  @UseGuards(ClientUserGuard, AdminRoleGuard)
  update(@Param('code') code: string, @Body() body: UpdatePromoDto): Promise<AdminPromoDto> {
    return this.promoAdminService.update(code, body);
  }
}
