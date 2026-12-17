import { describe, expect, it } from 'vitest';
import {
  buildNotConnectedEmailHtml,
  buildNotConnectedEmailSubject,
  type NotConnectedEmailLocale,
  type NotConnectedEmailStage,
} from './user-not-connected-email-templates';

const locales: NotConnectedEmailLocale[] = ['en', 'ru', 'ar', 'tr', 'id', 'hi', 'pt', 'es'];
const stages: NotConnectedEmailStage[] = [1, 24];
const cases = locales.flatMap((locale) => stages.map((stage) => ({ locale, stage })));

const htmlFor = (
  locale: NotConnectedEmailLocale,
  stage: NotConnectedEmailStage,
  promo?: { code: string; kind: 'percentage' | 'bonus_months'; value: number },
) =>
  buildNotConnectedEmailHtml({
    locale,
    stage,
    appUrl: 'https://thejungle.pro',
    supportUrl: 'mailto:support@jungle-vpn.com',
    promo,
  });

describe('not-connected email templates', () => {
  it.each(cases)('shows the given percentage promo in the $stage h $locale email', ({
    locale,
    stage,
  }) => {
    const html = htmlFor(locale, stage, { code: 'WELCOME_15', kind: 'percentage', value: 15 });

    expect(html).toContain('<strong>WELCOME_15</strong>');
    expect(html).toContain('15');
  });

  it.each(cases)('shows the given bonus-days promo in the $stage h $locale email', ({
    locale,
    stage,
  }) => {
    const html = htmlFor(locale, stage, { code: 'WELCOME_DAYS', kind: 'bonus_months', value: 7 });

    expect(html).toContain('<strong>WELCOME_DAYS</strong>');
    expect(html).toContain('7');
  });

  it.each(cases)('leaves the promo out of the $stage h $locale email without one', ({
    locale,
    stage,
  }) => {
    expect(htmlFor(locale, stage)).not.toContain('<strong>');
  });

  it.each(cases)('never says 48 hours have passed in the $stage h $locale email', ({
    locale,
    stage,
  }) => {
    expect(htmlFor(locale, stage)).not.toContain('48');
    expect(buildNotConnectedEmailSubject(locale, stage)).not.toContain('48');
  });

  it.each(locales)('gives the 1h and 24h %s emails different subjects', (locale) => {
    expect(buildNotConnectedEmailSubject(locale, 1)).not.toBe(
      buildNotConnectedEmailSubject(locale, 24),
    );
  });
});
