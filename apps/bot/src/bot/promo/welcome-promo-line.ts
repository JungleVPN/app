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
