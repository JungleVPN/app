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
