import { IconCategory2, IconHome, IconNetwork } from '@tabler/icons-react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import IconDevices from '../../../assets/icons/device-tab-icon.svg?react';
import IconPig from '../../../assets/icons/payment-tab-icon.svg?react';
import { useNavigation } from '../../../hooks';
import { useAppRoutes } from '../../../runtime';
import { useHasActiveBilling, useNavbarStore } from '../../../stores';
import { hapticImpact } from '../../../utils/browser/haptics';
import css from './Tabs.module.css';

type TabValue = 'home' | 'subscription' | 'payments' | 'devices' | 'menu';

interface TabDef {
  id: TabValue;
  label: string;
  icon: React.ReactNode;
}

const BASE_TAB_VALUES: TabValue[] = ['subscription', 'payments', 'devices', 'menu'];
/** An account that has never paid has nothing to manage yet. */
const PAY_FIRST_TAB_VALUES: TabValue[] = ['home', 'payments'];

const SPRING = { type: 'spring', stiffness: 400, damping: 35 } as const;
const PRESS_SPRING = { type: 'spring', stiffness: 500, damping: 40 } as const;

function normalizePath(p: string) {
  if (p === '/') return '/';
  return p.replace(/\/$/, '');
}

function getActiveTab(
  pathname: string,
  homePath: string,
  subscriptionPath: string,
  paymentPath: string,
  plansPath: string,
  devicesPath: string,
  menuPath: string,
): TabValue {
  const norm = normalizePath(pathname);
  const matches = (base: string) => {
    const b = normalizePath(base);
    return norm === b || norm.startsWith(`${b}/`);
  };
  if (matches(paymentPath) || matches(plansPath)) return 'payments';
  if (matches(homePath)) return 'home';
  if (matches(devicesPath)) return 'devices';
  if (matches(subscriptionPath)) return 'subscription';
  if (matches(menuPath)) return 'menu';
  return 'subscription';
}

export const Navbar = ({ variant }: { variant?: 'payFirst' }) => {
  const {
    profileHomePath,
    profileSubscriptionPath,
    profilePaymentPath,
    profilePlansPath,
    profileDevicesPath,
    profileMenuPath,
  } = useAppRoutes();
  const { isVisible } = useNavbarStore();
  const hasActiveMethod = useHasActiveBilling();
  const { t } = useTranslation();
  const navigate = useNavigation();
  const { pathname } = useLocation();

  const TAB_VALUES = variant === 'payFirst' ? PAY_FIRST_TAB_VALUES : BASE_TAB_VALUES;

  const activeTab = getActiveTab(
    pathname,
    profileHomePath,
    profileSubscriptionPath,
    profilePaymentPath,
    profilePlansPath,
    profileDevicesPath,
    profileMenuPath,
  );

  const listRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Map<TabValue, HTMLButtonElement>>(new Map());
  const activeTabRef = useRef(activeTab);
  const isDraggingRef = useRef(false);
  const didInitRef = useRef(false);
  const pendingAnimationRef = useRef<TabValue | null>(null);
  const lastPanEndTimeRef = useRef(0);

  const tabPositionsRef = useRef<Partial<Record<TabValue, { left: number; width: number }>>>({});
  const listWidthRef = useRef(0);

  const barScale = useMotionValue(1);

  const indicatorX = useMotionValue(0);
  const indicatorWidth = useMotionValue(0);

  const homeOverlap = useTransform(indicatorX, (x) => {
    const pos = tabPositionsRef.current.home;
    if (!pos || pos.width === 0) return 0;
    const w = indicatorWidth.get();
    const start = Math.max(x, pos.left);
    const end = Math.min(x + w, pos.left + pos.width);
    return Math.max(0, end - start) / pos.width;
  });

  const subscriptionOverlap = useTransform(indicatorX, (x) => {
    const pos = tabPositionsRef.current.subscription;
    if (!pos || pos.width === 0) return 0;
    const w = indicatorWidth.get();
    const start = Math.max(x, pos.left);
    const end = Math.min(x + w, pos.left + pos.width);
    return Math.max(0, end - start) / pos.width;
  });

  const paymentsOverlap = useTransform(indicatorX, (x) => {
    const pos = tabPositionsRef.current.payments;
    if (!pos || pos.width === 0) return 0;
    const w = indicatorWidth.get();
    const start = Math.max(x, pos.left);
    const end = Math.min(x + w, pos.left + pos.width);
    return Math.max(0, end - start) / pos.width;
  });

  const devicesOverlap = useTransform(indicatorX, (x) => {
    const pos = tabPositionsRef.current.devices;
    if (!pos || pos.width === 0) return 0;
    const w = indicatorWidth.get();
    const start = Math.max(x, pos.left);
    const end = Math.min(x + w, pos.left + pos.width);
    return Math.max(0, end - start) / pos.width;
  });

  const menuOverlap = useTransform(indicatorX, (x) => {
    const pos = tabPositionsRef.current.menu;
    if (!pos || pos.width === 0) return 0;
    const w = indicatorWidth.get();
    const start = Math.max(x, pos.left);
    const end = Math.min(x + w, pos.left + pos.width);
    return Math.max(0, end - start) / pos.width;
  });

  const overlapValues = useMemo(
    () => ({
      home: homeOverlap,
      subscription: subscriptionOverlap,
      payments: paymentsOverlap,
      devices: devicesOverlap,
      menu: menuOverlap,
    }),
    [homeOverlap, subscriptionOverlap, paymentsOverlap, devicesOverlap, menuOverlap],
  );

  const tabPaths = useMemo(
    () =>
      ({
        home: profileHomePath,
        subscription: profileSubscriptionPath,
        payments: hasActiveMethod ? profilePaymentPath : profilePlansPath,
        devices: profileDevicesPath,
        menu: profileMenuPath,
      }) satisfies Record<TabValue, string>,
    [
      profileHomePath,
      profileSubscriptionPath,
      profilePaymentPath,
      profilePlansPath,
      hasActiveMethod,
      profileDevicesPath,
      profileMenuPath,
    ],
  );

  const tabDefs = useMemo<TabDef[]>(
    () => [
      {
        id: 'home',
        label: t('profileTabs.home'),
        icon: <IconHome stroke={1.5} className='size-7' />,
      },
      {
        id: 'subscription',
        label: t('profileTabs.subscription'),
        icon: <IconNetwork stroke={1.5} className='size-7' />,
      },
      {
        id: 'payments',
        label: t('profileTabs.payment'),
        icon: <IconPig className='size-7' />,
      },
      {
        id: 'devices',
        label: t('profileTabs.devices'),
        icon: <IconDevices className='size-7' />,
      },
      {
        id: 'menu',
        label: t('profileTabs.menu'),
        icon: <IconCategory2 stroke={1.5} className='size-7' />,
      },
    ],
    [t],
  );

  const tabs = tabDefs.filter((tab) => TAB_VALUES.includes(tab.id));

  const tabRefCallbacks = useRef<Record<TabValue, (el: HTMLButtonElement | null) => void>>({
    home: (el) => {
      if (el) tabRefs.current.set('home', el);
      else tabRefs.current.delete('home');
    },
    subscription: (el) => {
      if (el) tabRefs.current.set('subscription', el);
      else tabRefs.current.delete('subscription');
    },
    payments: (el) => {
      if (el) tabRefs.current.set('payments', el);
      else tabRefs.current.delete('payments');
    },
    devices: (el) => {
      if (el) tabRefs.current.set('devices', el);
      else tabRefs.current.delete('devices');
    },
    menu: (el: HTMLButtonElement | null) => {
      if (el) tabRefs.current.set('menu', el);
      else tabRefs.current.delete('menu');
    },
  });

  useLayoutEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const measureAllTabs = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const listRect = list.getBoundingClientRect();
    listWidthRef.current = listRect.width;
    for (const id of TAB_VALUES) {
      const el = tabRefs.current.get(id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      tabPositionsRef.current[id] = {
        left: rect.left - listRect.left,
        width: rect.width,
      };
    }
  }, [TAB_VALUES]);

  const animateIndicatorTo = useCallback(
    (id: TabValue, instant = false) => {
      const pos = tabPositionsRef.current[id];
      if (!pos) return;
      if (instant) {
        indicatorX.set(pos.left);
        indicatorWidth.set(pos.width);
      } else {
        animate(indicatorX, pos.left, SPRING);
        animate(indicatorWidth, pos.width, SPRING);
      }
    },
    [indicatorX, indicatorWidth],
  );

  useLayoutEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    measureAllTabs();
    animateIndicatorTo(activeTabRef.current, true);
  }, [animateIndicatorTo, measureAllTabs]);

  useLayoutEffect(() => {
    if (isDraggingRef.current) return;
    if (pendingAnimationRef.current === activeTab) {
      pendingAnimationRef.current = null;
      return;
    }
    animateIndicatorTo(activeTab);
  }, [activeTab, animateIndicatorTo]);

  const findNearestTab = useCallback(
    (centerX: number): TabValue => {
      let nearest: TabValue = TAB_VALUES[0];
      let minDist = Number.POSITIVE_INFINITY;
      for (const id of TAB_VALUES) {
        const pos = tabPositionsRef.current[id];
        if (!pos) continue;
        const dist = Math.abs(centerX - (pos.left + pos.width / 2));
        if (dist < minDist) {
          minDist = dist;
          nearest = id;
        }
      }
      return nearest;
    },
    [TAB_VALUES],
  );

  const handleBarPressIn = useCallback(() => {
    animate(barScale, 1.02, PRESS_SPRING);
  }, [barScale]);

  const handleBarPressOut = useCallback(() => {
    animate(barScale, 1, PRESS_SPRING);
  }, [barScale]);

  const handlePanStart = useCallback(() => {
    isDraggingRef.current = true;
  }, []);

  const handlePan = useCallback(
    (_e: MouseEvent | TouchEvent | PointerEvent, info: { delta: { x: number } }) => {
      const newX = indicatorX.get() + info.delta.x;
      const currentWidth = indicatorWidth.get();
      const clamped = Math.max(0, Math.min(newX, listWidthRef.current - currentWidth));
      indicatorX.set(clamped);
    },
    [indicatorX, indicatorWidth],
  );

  const handlePanEnd = useCallback(() => {
    isDraggingRef.current = false;
    lastPanEndTimeRef.current = Date.now();
    const currentX = indicatorX.get();
    const currentWidth = indicatorWidth.get();
    const nearest = findNearestTab(currentX + currentWidth / 2);
    pendingAnimationRef.current = nearest;
    animateIndicatorTo(nearest);
    if (nearest !== activeTabRef.current) {
      hapticImpact('medium');
      navigate(tabPaths[nearest]);
    }
  }, [indicatorX, indicatorWidth, findNearestTab, navigate, tabPaths, animateIndicatorTo]);

  const handleTabClick = useCallback(
    (id: TabValue) => {
      if (isDraggingRef.current) return;
      if (Date.now() - lastPanEndTimeRef.current < 150) return;
      pendingAnimationRef.current = id;
      animateIndicatorTo(id);
      if (id !== activeTabRef.current) hapticImpact('medium');
      navigate(tabPaths[id]);
    },
    [navigate, tabPaths, animateIndicatorTo],
  );

  const clickHandlers = useRef<Record<TabValue, () => void>>({
    home: () => handleTabClick('home'),
    subscription: () => handleTabClick('subscription'),
    payments: () => handleTabClick('payments'),
    devices: () => handleTabClick('devices'),
    menu: () => handleTabClick('menu'),
  });
  useLayoutEffect(() => {
    clickHandlers.current = {
      home: () => handleTabClick('home'),
      subscription: () => handleTabClick('subscription'),
      payments: () => handleTabClick('payments'),
      devices: () => handleTabClick('devices'),
      menu: () => handleTabClick('menu'),
    };
  }, [handleTabClick]);

  return createPortal(
    <motion.div
      className={css.root}
      style={{ scale: barScale }}
      initial={false}
      animate={{ y: isVisible ? 0 : 'calc(100% + 24px)' }}
      transition={{ type: 'spring', stiffness: 400, damping: 35 }}
      onPointerDown={handleBarPressIn}
      onPointerUp={handleBarPressOut}
      onPointerCancel={handleBarPressOut}
    >
      <motion.div
        ref={listRef}
        role='tablist'
        aria-label={t('profileTabs.ariaLabel')}
        className={css.list}
        onPanStart={handlePanStart}
        onPan={handlePan}
        onPanEnd={handlePanEnd}
      >
        {/* Sliding pill — sits behind tab content */}
        <motion.div
          aria-hidden
          className={css.indicator}
          style={{ x: indicatorX, width: indicatorWidth }}
        />

        {tabs.map((tab) => {
          return (
            <motion.button
              key={tab.id}
              ref={tabRefCallbacks.current[tab.id]}
              type='button'
              role='tab'
              aria-selected={tab.id === activeTab}
              className={css.tab}
              style={{ '--tab-overlap': overlapValues[tab.id] } as React.CSSProperties}
              onClick={clickHandlers.current[tab.id]}
            >
              <span className={css.tabInner}>
                <span className={css.tabIcon}>{tab.icon}</span>
                <span className={css.tabLabel}>{tab.label}</span>
              </span>
            </motion.button>
          );
        })}
      </motion.div>
    </motion.div>,
    document.body,
  );
};
