import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Promo, PromoRedemption } from '@workspace/database';
import type {
  AdminPromoDto,
  CreatePromoDto,
  PromoDuration,
  PromoEffect,
  PromoEligibility,
  PromoMetadata,
  PromoScope,
  UpdatePromoDto,
} from '@workspace/types';
import { Repository } from 'typeorm';
import { normalizePromoCode } from './promo-code';

const DURATIONS: readonly PromoDuration[] = ['forever', 'first_payment', 'multiple_months'];
const ELIGIBILITIES: readonly PromoEligibility[] = ['all', 'expired_only', 'new'];
const SCOPES: readonly PromoScope[] = ['ru', 'global', 'all'];
const MAX_CODE_LENGTH = 64;

const isPositiveInt = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

const parseDate = (value: string | null, field: string): Date | null => {
  if (value === null) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new BadRequestException(`${field} is not a valid date`);
  return date;
};

function assertEffect(effect: PromoEffect): void {
  if (effect.type === 'bonus_months' && !isPositiveInt(effect.days))
    throw new BadRequestException('Bonus days must be a positive whole number');
  if (effect.type === 'percentage' && !(effect.percent > 0 && effect.percent <= 100))
    throw new BadRequestException('Percent must be above 0 and at most 100');
  if (effect.type === 'fixed_amount' && !(effect.amount > 0 && effect.currency.trim()))
    throw new BadRequestException('Fixed amount needs a positive amount and a currency');
  if (!['bonus_months', 'percentage', 'fixed_amount'].includes(effect.type))
    throw new BadRequestException('Unknown effect type');
}

function assertMetadata(metadata: PromoMetadata | null): void {
  if (metadata === null) return;
  const valid = Object.values(metadata).every(
    (value) => value === null || value === undefined || ['string', 'number'].includes(typeof value),
  );
  if (!valid) throw new BadRequestException('Metadata values must be text or numbers');
}

/** Checks the whole promo so a partial update is validated as the merged result. */
function assertValid(promo: Promo): void {
  if (!promo.code || promo.code.length > MAX_CODE_LENGTH)
    throw new BadRequestException(`Code is required and at most ${MAX_CODE_LENGTH} characters`);
  assertEffect(promo.effect);
  if (!DURATIONS.includes(promo.duration)) throw new BadRequestException('Unknown duration');
  if (promo.duration === 'multiple_months' && !isPositiveInt(promo.durationMonths))
    throw new BadRequestException('Duration months is required for multiple months');
  if (!ELIGIBILITIES.includes(promo.eligibility)) throw new BadRequestException('Unknown eligibility');
  if (!SCOPES.includes(promo.scope)) throw new BadRequestException('Unknown scope');
  if (promo.planPeriods !== null && !(promo.planPeriods.length > 0 && promo.planPeriods.every(isPositiveInt)))
    throw new BadRequestException('Plan periods must be a non-empty list of positive day counts');
  if (!isPositiveInt(promo.perUserLimit)) throw new BadRequestException('Per-user limit must be at least 1');
  if (promo.maxRedemptions !== null && !isPositiveInt(promo.maxRedemptions))
    throw new BadRequestException('Max redemptions must be at least 1');
  if (promo.startsAt && promo.endsAt && promo.endsAt < promo.startsAt)
    throw new BadRequestException('End date must not be before the start date');
  assertMetadata(promo.metadata);
}

const fieldsFromDto = (dto: UpdatePromoDto): Partial<Promo> => {
  const { startsAt, endsAt, ...rest } = dto;
  return {
    ...rest,
    ...(startsAt === undefined ? {} : { startsAt: parseDate(startsAt, 'Start date') }),
    ...(endsAt === undefined ? {} : { endsAt: parseDate(endsAt, 'End date') }),
  };
};

type PromoUsage = { redemptionCount: number; userCount: number };
const NO_USAGE: PromoUsage = { redemptionCount: 0, userCount: 0 };

const sameEffect = (a: PromoEffect, b: PromoEffect): boolean =>
  JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

const withoutStaleDuration = (promo: Promo): Promo =>
  promo.duration === 'multiple_months' ? promo : { ...promo, durationMonths: null };

@Injectable()
export class PromoAdminService {
  constructor(
    @InjectRepository(Promo) private readonly promoRepo: Repository<Promo>,
    @InjectRepository(PromoRedemption) private readonly redemptionRepo: Repository<PromoRedemption>,
  ) {}

  /** Redemptions and distinct redeeming users per promo code, in one grouped query. */
  private async usageByCode(codes: string[]): Promise<Map<string, PromoUsage>> {
    if (codes.length === 0) return new Map();
    const rows = await this.redemptionRepo
      .createQueryBuilder('r')
      .select('r.promoCode', 'code')
      .addSelect('COUNT(*)', 'redemptions')
      .addSelect('COUNT(DISTINCT r.userId)', 'users')
      .where('r.promoCode IN (:...codes)', { codes })
      .groupBy('r.promoCode')
      .getRawMany<{ code: string; redemptions: string; users: string }>();
    return new Map(
      rows.map((row) => [
        row.code,
        { redemptionCount: Number(row.redemptions), userCount: Number(row.users) },
      ]),
    );
  }

  private toDto(promo: Promo, usage: PromoUsage = NO_USAGE): AdminPromoDto {
    return {
      code: promo.code,
      effect: promo.effect,
      duration: promo.duration,
      durationMonths: promo.durationMonths,
      planPeriods: promo.planPeriods,
      startsAt: promo.startsAt?.toISOString() ?? null,
      endsAt: promo.endsAt?.toISOString() ?? null,
      maxRedemptions: promo.maxRedemptions,
      perUserLimit: promo.perUserLimit,
      eligibility: promo.eligibility,
      scope: promo.scope,
      featured: promo.featured,
      metadata: promo.metadata,
      active: promo.active,
      redemptionCount: usage.redemptionCount,
      userCount: usage.userCount,
      createdAt: promo.createdAt.toISOString(),
      updatedAt: promo.updatedAt.toISOString(),
    };
  }

  async list(): Promise<AdminPromoDto[]> {
    const promos = await this.promoRepo.find({ order: { createdAt: 'DESC' } });
    const usage = await this.usageByCode(promos.map((promo) => promo.code));
    return promos.map((promo) => this.toDto(promo, usage.get(promo.code)));
  }

  async create(dto: CreatePromoDto): Promise<AdminPromoDto> {
    const code = normalizePromoCode(dto.code);
    const draft = withoutStaleDuration(
      this.promoRepo.create({ ...fieldsFromDto(dto), code } as Promo) as Promo,
    );
    assertValid(draft);
    if (await this.promoRepo.findOneBy({ code }))
      throw new ConflictException(`Promo ${code} already exists`);
    return this.toDto(await this.promoRepo.save(draft));
  }

  async update(rawCode: string, dto: UpdatePromoDto): Promise<AdminPromoDto> {
    const existing = await this.promoRepo.findOneBy({ code: normalizePromoCode(rawCode) });
    if (!existing) throw new NotFoundException(`Promo ${rawCode} not found`);
    const merged = withoutStaleDuration({ ...existing, ...fieldsFromDto(dto) });
    assertValid(merged);
    if (dto.effect && !sameEffect(dto.effect, existing.effect)) {
      const redemptions = await this.redemptionRepo.countBy({ promoCode: existing.code });
      if (redemptions > 0)
        throw new ConflictException(`Promo ${existing.code} was already redeemed; its effect is locked`);
    }
    const saved = await this.promoRepo.save(merged);
    return this.toDto(saved, (await this.usageByCode([saved.code])).get(saved.code));
  }
}
