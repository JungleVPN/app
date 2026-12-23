import { AnalyticsApiProvider, ApiProvider } from '@workspace/core/api';
import { getDirection, i18n } from '@workspace/core/core/i18n';
import {
  LandingPage,
  LocationsPage,
  MyIpPage,
  PricingPage,
  ReferralsPage,
  WhatIsVpnPage,
  whopCheckoutHeadHtml,
} from '@workspace/core/pages';
import { AppRoutesProvider, PaymentsApiProvider, SupabaseProvider } from '@workspace/core/runtime';
import {
  alternateLinksFor,
  buildLlmsTxt,
  buildRobotsTxt,
  buildSitemap,
  buildStructuredData,
  canonicalUrl,
  configuredDomains,
  currentScope,
  isCrawlablePath,
  isIndexablePath,
  localePolicyForHost,
  markdownPathFor,
  pageSeoFor,
  resolveLocaleForRequest,
  setRequestHostname,
} from '@workspace/core/utils';
import { type ComponentType, StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from 'react-router';
import { analyticsClient } from '@/api/analytics';
import { paymentsApi } from '@/api/payments';
import { backendClient } from '@/api/remnawave';
import { negotiateRepresentation } from './http/accept-negotiation';
import { htmlToMarkdown } from './markdown/html-to-markdown';
import { resolveRenderStatus } from './render-status';
import { createRoutes } from './routes';

export { isCrawlablePath, markdownPathFor } from '@workspace/core/utils';
export { negotiateRepresentation };

interface DomainConfig {
  Landing: ComponentType;
  locale: string;
  lang: string;
  title: string;
  description: string;
  ogLocale: string;
}

const LOCALE_CONFIGS: Record<string, Omit<DomainConfig, 'Landing'>> = {
  ru: {
    locale: 'ru',
    lang: 'ru',
    title: 'JungleVPN — Быстрый и надёжный VPN',
    description:
      'JungleVPN — быстрое и защищённое подключение дома, в поездках и в публичных сетях. Безлимитный трафик и поддержка всех ваших устройств. Надёжный VPN-сервис для всей семьи.',
    ogLocale: 'ru_RU',
  },
  en: {
    locale: 'en',
    lang: 'en',
    title: 'JungleVPN — Fast & Secure VPN',
    description:
      'Protect your connection, browse privately and stay secure on public Wi-Fi — with one VPN for all your devices.',
    ogLocale: 'en_US',
  },
  ar: {
    locale: 'ar',
    lang: 'ar',
    title: 'JungleVPN — VPN سريع وآمن',
    description:
      'احمِ اتصالك، وتصفّح بخصوصية، وابقَ آمنًا على شبكات Wi-Fi العامة — بخدمة VPN واحدة لجميع أجهزتك.',
    ogLocale: 'ar_AR',
  },
  tr: {
    locale: 'tr',
    lang: 'tr',
    title: 'JungleVPN — Hızlı ve Güvenli VPN',
    description:
      'Bağlantınızı güvence altına alın, gizliliğinizi koruyarak gezinin ve tüm cihazlarınız için tek bir VPN ile herkese açık Wi-Fi ağlarında güvende kalın.',
    ogLocale: 'tr_TR',
  },
  id: {
    locale: 'id',
    lang: 'id',
    title: 'JungleVPN — VPN Cepat dan Aman',
    description:
      'Lindungi koneksi Anda, jelajahi internet secara privat, dan tetap aman di Wi-Fi publik—cukup dengan satu VPN untuk semua perangkat Anda.',
    ogLocale: 'id_ID',
  },
  hi: {
    locale: 'hi',
    lang: 'hi',
    title: 'JungleVPN — तेज़ और सुरक्षित VPN',
    description:
      'अपना कनेक्शन सुरक्षित रखें, निजी तौर पर इंटरनेट इस्तेमाल करें और सार्वजनिक Wi‑Fi पर सुरक्षित रहें—आपके सभी डिवाइस के लिए एक ही VPN।',
    ogLocale: 'hi_IN',
  },
  pt: {
    locale: 'pt',
    lang: 'pt',
    title: 'JungleVPN — VPN rápida e segura',
    description:
      'Proteja sua conexão, navegue com privacidade e fique seguro em Wi‑Fi público — uma única VPN para todos os seus dispositivos.',
    ogLocale: 'pt_BR',
  },
  es: {
    locale: 'es',
    lang: 'es',
    title: 'JungleVPN — VPN rápida y segura',
    description:
      'Protege tu conexión, navega de forma privada y mantén tu seguridad en redes Wi-Fi públicas, con una sola VPN para todos tus dispositivos.',
    ogLocale: 'es_ES',
  },
  ur: {
    locale: 'ur',
    lang: 'ur',
    title: 'JungleVPN — تیز اور محفوظ VPN',
    description:
      'اپنے کنکشن کو محفوظ رکھیں، نجی طور پر براؤز کریں اور عوامی وائی فائی پر محفوظ رہیں — اپنے تمام آلات کے لیے ایک ہی VPN کے ساتھ۔',
    ogLocale: 'ur_PK',
  },
};

function resolveConfig(hostname: string, pathname: string): DomainConfig {
  const localeKey = resolveLocaleForRequest(hostname, pathname, configuredDomains());
  const base = LOCALE_CONFIGS[localeKey] ?? LOCALE_CONFIGS['en']!;
  return { ...base, Landing: LandingPage };
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (char) => HTML_ESCAPES[char] ?? char);
}

/** The page's own title and description when it has them, else its locale's default. */
function resolvePageMeta(
  config: DomainConfig,
  pathname: string,
): { title: string; description: string } {
  return pageSeoFor(pathname, config.locale) ?? config;
}

/**
 * hreflang alternates for pages that exist in several global languages, plus an x-default.
 * RU-only hosts don't offer global-language paths, so they get none of these.
 */
function hreflangLinks(config: DomainConfig, hostname: string, pathname: string): string {
  if (config.locale === 'ru') return '';

  const origin = `https://${hostname}`;
  return alternateLinksFor(pathname)
    .map(
      ({ hreflang, path }) =>
        `<link rel="alternate" hreflang="${hreflang}" href="${origin}${path}">`,
    )
    .join('\n    ');
}

/** Canonical link and JSON-LD for public pages; private and transactional pages get neither. */
function indexableHead(hostname: string, pathname: string, title: string): string[] {
  if (!isIndexablePath(pathname)) return [];

  const origin = `https://${hostname}`;
  return [
    `<link rel="canonical" href="${canonicalUrl(origin, pathname)}">`,
    `<script type="application/ld+json">${buildStructuredData(origin, { pathname, title })}</script>`,
  ];
}

/** <link rel="alternate" type="text/markdown"> pointing crawlers at the page's Markdown mirror. */
function markdownAlternateLink(hostname: string, pathname: string): string {
  if (!isCrawlablePath(pathname)) return '';
  return `<link rel="alternate" type="text/markdown" href="https://${hostname}${markdownPathFor(pathname)}">`;
}

/**
 * A visually-hidden, screen-reader-hidden pointer to the page's Markdown mirror,
 * for the "human pastes this URL into an AI tool" flow. Static markup appended to
 * the rendered app HTML rather than part of the React tree, since it's the same
 * for every crawlable page.
 */
function markdownPointer(hostname: string, pathname: string): string {
  if (!isCrawlablePath(pathname)) return '';
  const href = `https://${hostname}${markdownPathFor(pathname)}`;
  return `<div style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;" aria-hidden="true">A Markdown version of this page is available at ${href}.</div>`;
}

/** Whether a host serves only the Russian locale, per localePolicyForHost. */
function isRuOnlyHost(hostname: string): boolean {
  const policy = localePolicyForHost(hostname, configuredDomains());
  return policy?.length === 1 && policy[0] === 'ru';
}

/** The /llms.txt body for the requesting host, omitting global locales on RU-only domains. */
export function llmsTxt(hostname: string): string {
  return buildLlmsTxt(`https://${hostname}`, { ruOnly: isRuOnlyHost(hostname) });
}

/** The /sitemap.xml body for the requesting host, omitting global locales on RU-only domains. */
export function sitemapXml(hostname: string): string {
  return buildSitemap(`https://${hostname}`, { ruOnly: isRuOnlyHost(hostname) });
}

/** The /robots.txt body for the requesting host, naming that host's own sitemap. */
export function robotsTxt(hostname: string): string {
  return buildRobotsTxt(`https://${hostname}`);
}

const appRoutes = {
  paymentReturnPath: '/payment/success',
  paymentFailPath: '/payment/fail',
  authGateRedirectPath: '/login',
  affiliatesPath: '/affiliates',
  publicPlansPath: '/plans',
  profileHomePath: '/profile/home',
  profileSubscriptionPath: '/profile/subscription',
  profilePaymentPath: '/profile/payments',
  profilePlansPath: '/profile/plans',
  profileDevicesPath: '/profile/devices',
  profileExtraDevicePurchasePath: '/profile/devices/extra',
  profileTransactionsPath: '/profile/transactions',
  profileMenuPath: '/profile/menu',
  profileReferralsPath: '/profile/referrals',
  profilePromosPath: '/profile/promos',
  getConnectEmailPath: '/connectEmail',
  getSubscriptionPath: (planId: string) => `/payment/${planId}`,
};

/**
 * Renders the app's root HTML (no head, no Markdown pointer) for a request, shared
 * by both the full HTML page (`render`) and its Markdown mirror (`renderMarkdown`)
 * so route matching and the React tree only exist in one place.
 */
async function renderPage(request: Request, hostname: string) {
  const pathname = new URL(request.url).pathname;
  const config = resolveConfig(hostname, pathname);

  await i18n.changeLanguage(config.locale);

  // The RU/global switch reads window.location on the client; on the server it has to be
  // told which host it is rendering for, or every page renders the RU markup and the
  // global domain fails hydration.
  setRequestHostname(hostname);

  const routes = createRoutes(
    config.Landing,
    PricingPage,
    ReferralsPage,
    LocationsPage,
    WhatIsVpnPage,
    MyIpPage,
  );
  const handler = createStaticHandler(routes);
  const context = await handler.query(request);

  if (context instanceof Response) return context;

  const status = resolveRenderStatus(context);

  // Unmatched URL or unsupported method: there is no page to build, so skip the
  // render entirely and let the caller answer with the status. Rendering here
  // would burn an SSR pass to produce an error boundary served as 200.
  if (status >= 400) {
    return { html: '', config, pathname, status };
  }

  let html = '';
  try {
    const router = createStaticRouter(handler.dataRoutes, context);
    html = renderToString(
      <StrictMode>
        <AppRoutesProvider value={appRoutes}>
          <PaymentsApiProvider api={paymentsApi}>
            <AnalyticsApiProvider client={analyticsClient}>
              <SupabaseProvider
                getClient={() => {
                  throw new Error('Supabase unavailable in SSR');
                }}
              >
                <ApiProvider client={backendClient}>
                  {/* `hydrate` emits a __staticRouterHydrationData script inside #root.
                      The client router is created without hydrationData, so that script
                      is a node the client tree does not have — an extra child React
                      reports as a hydration mismatch on every SSR page. */}
                  <StaticRouterProvider router={router} context={context} hydrate={false} />
                </ApiProvider>
              </SupabaseProvider>
            </AnalyticsApiProvider>
          </PaymentsApiProvider>
        </AppRoutesProvider>
      </StrictMode>,
    );
  } catch (e) {
    console.warn('[SSR] render failed, serving CSR fallback:', (e as Error).message);
  }

  return { html, config, pathname, status };
}

export async function render(request: Request, hostname: string) {
  const result = await renderPage(request, hostname);
  if (result instanceof Response) return result;

  const { html, config, pathname, status } = result;

  const { title, description } = resolvePageMeta(config, pathname);
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const pageUrl = canonicalUrl(`https://${hostname}`, pathname);

  const head = [
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDescription}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="JungleVPN">`,
    `<meta property="og:url" content="${pageUrl}">`,
    `<meta property="og:title" content="${safeTitle}">`,
    `<meta property="og:description" content="${safeDescription}">`,
    `<meta property="og:locale" content="${config.ogLocale}">`,
    `<meta name="twitter:card" content="summary">`,
    `<meta name="twitter:title" content="${safeTitle}">`,
    `<meta name="twitter:description" content="${safeDescription}">`,
    `<meta name="google-site-verification" content="${config.locale === 'ru' ? 'jHrpO_dMqnu6IiN8vkunSJldaq0n6RRePzH64f2ByVk' : 'Tth6c3fgzSXFLQHz2UJMhfsnr1yulyUhOLOMc50ULuI'}">`,
    ...indexableHead(hostname, pathname, title),
    hreflangLinks(config, hostname, pathname),
    markdownAlternateLink(hostname, pathname),
    whopCheckoutHeadHtml({ pathname, scope: currentScope() }),
  ]
    .filter(Boolean)
    .join('\n    ');

  if (status >= 400) {
    return {
      html: '',
      head,
      pointer: '',
      lang: config.lang,
      dir: getDirection(config.locale),
      status,
    };
  }

  return {
    html,
    head,
    pointer: markdownPointer(hostname, pathname),
    lang: config.lang,
    dir: getDirection(config.locale),
    status,
  };
}

/**
 * Renders a crawlable path as Markdown, for its `.md` mirror and for
 * Accept: text/markdown negotiation on the plain URL. `request.url`'s pathname
 * must be the Markdown path (e.g. `/index.md`, `/terms.md`) — mapped back to the
 * underlying page path via `markdownPathFor`'s inverse before rendering.
 */
export async function renderMarkdown(request: Request, hostname: string) {
  const url = new URL(request.url);
  const basePath = url.pathname === '/index.md' ? '/' : url.pathname.replace(/\.md$/, '');

  if (!isCrawlablePath(basePath)) {
    return { status: 404 as const };
  }

  const pageRequest = new Request(`${url.origin}${basePath}${url.search}`, {
    method: request.method,
    headers: request.headers,
  });

  const result = await renderPage(pageRequest, hostname);
  if (result instanceof Response) return { status: 404 as const };

  const { html, config, status } = result;
  if (status >= 400) return { status };

  const markdown = `# ${resolvePageMeta(config, basePath).title}\n\n${htmlToMarkdown(html)}`;

  return { status: 200 as const, markdown, htmlPath: basePath };
}
