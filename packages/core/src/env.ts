/**
 * Shared env vars read directly from Vite's import.meta.env.
 * Both apps point `envDir` at the monorepo root in their vite.config.ts,
 * so these PUBLIC_* values are available to all packages at bundle time —
 * no React context or provider required.
 */
import { apiRoutes } from '@workspace/types';

export const coreEnv = {
  subpageConfigUuid: (import.meta.env.PUBLIC_SUBPAGE_CONFIG ?? '') as string,

  successStickerFileId: (import.meta.env.PUBLIC_SUCCESS_STICKER_FILE_ID ?? '') as string,
  failStickerFileId: (import.meta.env.PUBLIC_FAIL_STICKER_FILE_ID ?? '') as string,
  welcomeStickerFileId: (import.meta.env.PUBLIC_WELCOME_STICKER_FILE_ID ?? '') as string,
  menuStickerFileId: (import.meta.env.PUBLIC_MENU_STICKER_FILE_ID ?? '') as string,
  extraDeviceStickerFileId: (import.meta.env.PUBLIC_EXTRA_DEVICE_STICKER_FILE_ID ?? '') as string,
  promoCodeStickerFileId: (import.meta.env.PUBLIC_PROMO_CODE_STICKER_FILE_ID ?? '') as string,
  referralsStickerFileId: (import.meta.env.PUBLIC_REFERRALS_STICKER_FILE_ID ?? '') as string,
  affiliateStickerFileId: (import.meta.env.PUBLIC_AFFILIATE_STICKER_FILE_ID ?? '') as string,
  walletLoadingStickerFileId: (import.meta.env.PUBLIC_WALLET_LOADING_STICKER_FILE_ID ??
    '') as string,

  tmaAppUrl: (import.meta.env.PUBLIC_TMA_APP_URL ?? '') as string,
  webAppUrl: (import.meta.env.PUBLIC_WEB_APP_URL ?? '') as string,
  ruUrl: (import.meta.env.PUBLIC_DOMAIN_RU ?? '') as string,
  globalUrl: (import.meta.env.PUBLIC_DOMAIN_GLOBAL ?? '') as string,
  supportUrl: (import.meta.env.PUBLIC_SUPPORT_TG_URL ?? '') as string,
  supportEmail: (import.meta.env.PUBLIC_SUPPORT_EMAIL ?? '') as string,
  botUrl: (import.meta.env.PUBLIC_BOT_URL ?? '') as string,
  paymentsUrl: (import.meta.env.PUBLIC_PAYMENTS_URL ?? '') as string,
  remnawaveUrl: (import.meta.env.PUBLIC_REMNAWAVE_URL ?? '') as string,
  analyticsUrl: (import.meta.env.PUBLIC_ANALYTICS_URL ?? '') as string,
  affiliatePortalUrl: (import.meta.env.PUBLIC_AFFILIATE_PORTAL_URL ?? '') as string,
  supabaseUrl: (import.meta.env.PUBLIC_SUPABASE_URL ?? '') as string,
  supabaseAnonKey: (import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '') as string,
  mapboxAccessToken: (import.meta.env.PUBLIC_MAPBOX_ACCESS_TOKEN ?? '') as string,

  extraDevicePriceRUB: Number(import.meta.env.PUBLIC_EXTRA_DEVICE_PRICE_RUB ?? ''),
  extraDevicePriceEUR: Number(import.meta.env.PUBLIC_EXTRA_DEVICE_PRICE_EUR ?? ''),
  extraDevicePriceStars: Number(import.meta.env.PUBLIC_EXTRA_DEVICE_PRICE_STARS ?? ''),

  deviceLimit: Number(import.meta.env.PUBLIC_HWID_LIMIT ?? ''),

  referralFirstPaymentRate: Number(import.meta.env.PUBLIC_REFERRAL_FIRST_PAYMENT_RATE ?? ''),
  referralRecurringRate: Number(import.meta.env.PUBLIC_REFERRAL_RECURRING_PAYMENT_RATE ?? ''),

  trialPeriodInDays: Number(import.meta.env.PUBLIC_TRIAL_PERIOD_IN_DAYS ?? 3),

  admins: new Set(
    ((import.meta.env.PUBLIC_ADMINS ?? '') as string)
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean),
  ),
} as const;

export function getTelegramStickerUrl(fileId: string): string {
  const { botUrl } = coreEnv;
  return fileId && botUrl ? `${botUrl}${apiRoutes.bot.telegramSticker(fileId)}` : '';
}
