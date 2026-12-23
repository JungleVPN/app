import {
  AffiliatePage,
  CookiePolicyPage,
  PrivacyPolicyPage,
  ProfileLayout,
  ProtectedPaymentPage,
  ProtectedProfileSubscriptionPage,
  TelegramAutoConnectPage,
  TermsPage,
} from '@workspace/core';
import {
  ProtectedDevicesPage,
  ProtectedHomePage,
  ProtectedMenuPage,
  ProtectedPlansPage,
  ProtectedPromoRedemptionsPage,
  ProtectedPromosAdminPage,
  ProtectedReferralsPage,
  ProtectedTransactionDetailsPage,
  ProtectedTransactionsPage,
  SubscriptionFailPage,
  SubscriptionSuccessPage,
} from '@workspace/core/pages';
import { createElement } from 'react';
import { createMemoryRouter, Navigate } from 'react-router';
import { TmaRootLayout } from '@/layouts/TmaRootLayout';

/**
 * TMA uses createMemoryRouter (no URL bar). Route paths mirror the web app
 * exactly so both platforms share the same AppRoutes config:
 *
 *   /connectEmail          — onboarding for new Telegram users (no ProfileLayout)
 *   /profile/home             — welcome screen, for an account that never paid
 *   /profile/subscription     — subscription tab
 *   /profile/payments         — payments tab
 *   /profile/devices          — devices tab
 *   /terms                    — terms page
 *   /privacy                  — privacy policy page
 *   /cookies                  — cookie policy page
 *   /affiliates               — public affiliate program page
 *   /payment/success|fail     — YooKassa return pages: outside Telegram's mobile
 *                               apps the provider's exit button reopens the
 *                               mini app at this path
 *   /pricing                  — the fail page's retry target, sent to the plans tab
 *
 * initialEntries: deep-links (e.g. tma.domain.com/profile/payments) are
 * respected by seeding the memory router with window.location.pathname.
 * A bare `/` (default TMA launch URL) is normalised to /profile/subscription
 * so there is always a matched route on first render.
 */

const initialPath =
  !window.location.pathname || window.location.pathname === '/'
    ? '/profile/subscription'
    : window.location.pathname;

export const router = createMemoryRouter(
  [
    {
      Component: TmaRootLayout,
      children: [
        {
          // Account setup for first-time TMA users: created from the Telegram
          // identity, with no email step. The old email form is ConnectEmailPage.
          // No ProfileLayout wrapper because there is no rmnUser yet at this point.
          path: 'connectEmail',
          Component: TelegramAutoConnectPage,
        },
        {
          path: 'profile',
          Component: ProfileLayout,
          children: [
            {
              path: 'home',
              Component: ProtectedHomePage,
            },
            {
              path: 'subscription',
              Component: ProtectedProfileSubscriptionPage,
            },
            {
              path: 'plans',
              Component: ProtectedPlansPage,
            },
            {
              path: 'payments/:planId?',
              Component: ProtectedPaymentPage,
            },
            {
              path: 'devices',
              Component: ProtectedDevicesPage,
            },
            {
              path: 'transactions',
              Component: ProtectedTransactionsPage,
            },
            {
              path: 'transactions/:paymentId',
              Component: ProtectedTransactionDetailsPage,
            },
            {
              path: 'menu',
              Component: ProtectedMenuPage,
            },
            {
              path: 'promos/redemptions',
              Component: ProtectedPromoRedemptionsPage,
            },
            {
              path: 'promos',
              Component: ProtectedPromosAdminPage,
            },
            {
              path: 'referrals',
              Component: ProtectedReferralsPage,
            },
          ],
        },
        {
          path: 'terms',
          Component: TermsPage,
        },
        {
          path: 'privacy',
          Component: PrivacyPolicyPage,
        },
        {
          path: 'cookies',
          Component: CookiePolicyPage,
        },
        {
          path: 'affiliates',
          Component: AffiliatePage,
        },
        {
          path: 'payment/success',
          Component: SubscriptionSuccessPage,
        },
        {
          path: 'payment/fail',
          Component: SubscriptionFailPage,
        },
        {
          path: 'pricing',
          element: createElement(Navigate, { to: '/profile/plans', replace: true }),
        },
      ],
    },
  ],
  {
    initialEntries: [initialPath],
    initialIndex: 0,
  },
);
