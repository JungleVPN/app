import { toDateString } from '@bot/utils/utils';
import { InlineKeyboard } from 'grammy';
import type { WelcomePromo } from './welcome-promo.service';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

export function withWelcomePromoLine({
  text,
  promo,
  translate,
}: {
  text: string;
  promo: WelcomePromo | null;
  translate: Translate;
}): string {
  if (!promo) return text;

  const line = translate('welcome-promo-line', {
    kind: promo.kind,
    value: promo.value,
    code: promo.code,
  });
  return `${text}\n\n${line}`;
}

export function withCopyPromoButton({
  keyboard,
  promo,
  label,
}: {
  keyboard: InlineKeyboard;
  promo: WelcomePromo | null;
  label: string;
}): InlineKeyboard {
  if (!promo) return keyboard;
  return InlineKeyboard.from(keyboard.inline_keyboard).row().copyText(label, promo.code);
}

/**
 * The welcome promo as the rich /start message shows it: the reward with a pill that copies the
 * code, and the promo's end when it has one.
 */
export function startPromoText({
  promo,
  translate,
}: {
  promo: WelcomePromo;
  translate: Translate;
}): string {
  const reward = translate('start-promo-text', {
    kind: promo.kind,
    value: promo.value,
    code: promo.code,
  });
  return promo.endsAt
    ? `${reward}<p>${translate('promo-ends-line', { endsAt: toDateString(promo.endsAt) })}</p>`
    : reward;
}

/** Rich HTML breaks lines only where <br> and <p> say, so the line breaks of a translation go. */
export const toRichHtml = (parts: string[]): string => parts.join('').replace(/\n/g, '');
