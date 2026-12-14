import type {
  AdminPromoDto,
  CreatePromoDto,
  PromoDuration,
  PromoEffect,
  PromoEligibility,
  PromoMetadata,
  PromoScope,
} from '@workspace/types';

export type MetadataRow = { key: string; value: string };

/** Everything the form edits, as the strings its inputs hold. */
export type PromoFormValues = {
  code: string;
  effectType: PromoEffect['type'];
  effectValue: string;
  currency: string;
  duration: PromoDuration;
  durationMonths: string;
  planPeriods: string;
  startsAt: string;
  endsAt: string;
  maxRedemptions: string;
  perUserLimit: string;
  eligibility: PromoEligibility;
  scope: PromoScope;
  featured: boolean;
  active: boolean;
  metadata: MetadataRow[];
};

export type PromoFormErrors = Partial<Record<keyof PromoFormValues, string>>;

export type PromoFormResult =
  | { ok: true; value: CreatePromoDto }
  | { ok: false; errors: PromoFormErrors };

export const emptyPromoForm: PromoFormValues = {
  code: '',
  effectType: 'percentage',
  effectValue: '',
  currency: 'USD',
  duration: 'forever',
  durationMonths: '',
  planPeriods: '',
  startsAt: '',
  endsAt: '',
  maxRedemptions: '',
  perUserLimit: '1',
  eligibility: 'all',
  scope: 'global',
  featured: false,
  active: true,
  metadata: [],
};

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO instant → the local `YYYY-MM-DDTHH:mm` a datetime-local input shows. */
const isoToLocalInput = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const localInputToIso = (value: string): string | null => (value ? new Date(value).toISOString() : null);

const effectValueOf = (effect: PromoEffect): string =>
  String(
    effect.type === 'bonus_months' ? effect.days : effect.type === 'percentage' ? effect.percent : effect.amount,
  );

export const promoToForm = (promo: AdminPromoDto): PromoFormValues => ({
  code: promo.code,
  effectType: promo.effect.type,
  effectValue: effectValueOf(promo.effect),
  currency: promo.effect.type === 'fixed_amount' ? promo.effect.currency : emptyPromoForm.currency,
  duration: promo.duration,
  durationMonths: promo.durationMonths === null ? '' : String(promo.durationMonths),
  planPeriods: promo.planPeriods?.join(', ') ?? '',
  startsAt: isoToLocalInput(promo.startsAt),
  endsAt: isoToLocalInput(promo.endsAt),
  maxRedemptions: promo.maxRedemptions === null ? '' : String(promo.maxRedemptions),
  perUserLimit: String(promo.perUserLimit),
  eligibility: promo.eligibility,
  scope: promo.scope,
  featured: promo.featured,
  active: promo.active,
  metadata: Object.entries(promo.metadata ?? {}).map(([key, value]) => ({
    key,
    value: value === null || value === undefined ? '' : String(value),
  })),
});

const parseNumber = (text: string): number | null => {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : NaN;
};

const NUMERIC = /^-?\d+(\.\d+)?$/;

const metadataFromRows = (rows: MetadataRow[]): PromoMetadata | null => {
  const entries = rows
    .filter((row) => row.key.trim())
    .map((row) => [row.key.trim(), row.value.trim()] as const)
    .map(([key, value]) => [key, value === '' ? null : NUMERIC.test(value) ? Number(value) : value] as const);
  return entries.length === 0 ? null : Object.fromEntries(entries);
};

const effectFrom = (values: PromoFormValues, effectValue: number): PromoEffect =>
  values.effectType === 'bonus_months'
    ? { type: 'bonus_months', days: effectValue }
    : values.effectType === 'percentage'
      ? { type: 'percentage', percent: effectValue }
      : { type: 'fixed_amount', amount: effectValue, currency: values.currency.trim().toUpperCase() };

/** Light client-side checks (presence, numeric shape); the server enforces the business rules. */
export function formToPromoPayload(values: PromoFormValues): PromoFormResult {
  const errors: PromoFormErrors = {};
  const required = 'required';
  const invalid = 'invalid';

  if (!values.code.trim()) errors.code = required;

  const effectValue = parseNumber(values.effectValue);
  if (effectValue === null) errors.effectValue = required;
  else if (Number.isNaN(effectValue)) errors.effectValue = invalid;
  if (values.effectType === 'fixed_amount' && !values.currency.trim()) errors.currency = required;

  const perUserLimit = parseNumber(values.perUserLimit);
  if (perUserLimit === null) errors.perUserLimit = required;
  else if (Number.isNaN(perUserLimit)) errors.perUserLimit = invalid;

  const maxRedemptions = parseNumber(values.maxRedemptions);
  if (Number.isNaN(maxRedemptions)) errors.maxRedemptions = invalid;

  const durationMonths = parseNumber(values.durationMonths);
  if (values.duration === 'multiple_months' && durationMonths === null) errors.durationMonths = required;
  if (Number.isNaN(durationMonths)) errors.durationMonths = invalid;

  const periodParts = values.planPeriods.split(',').map((part) => part.trim()).filter(Boolean);
  const periods = periodParts.map(Number);
  if (periods.some((n) => !Number.isFinite(n))) errors.planPeriods = invalid;

  if (Object.keys(errors).length > 0 || effectValue === null || perUserLimit === null) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      code: values.code.trim(),
      effect: effectFrom(values, effectValue),
      duration: values.duration,
      durationMonths: values.duration === 'multiple_months' ? durationMonths : null,
      planPeriods: periods.length === 0 ? null : periods,
      startsAt: localInputToIso(values.startsAt),
      endsAt: localInputToIso(values.endsAt),
      maxRedemptions,
      perUserLimit,
      eligibility: values.eligibility,
      scope: values.scope,
      featured: values.featured,
      metadata: metadataFromRows(values.metadata),
      active: values.active,
    },
  };
}
