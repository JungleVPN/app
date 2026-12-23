import { Avatar } from '@heroui/react';
import { useAuthStore } from '@workspace/core';
import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { useRemnawaveApi } from '../../../api';
import Logo from '../../../assets/Logo_dark.svg?react';
import LogoDark from '../../../assets/Logo_dark.svg?react';
import { useTheme } from '../../../hooks';
import { usePlatformStore } from '../../../stores';
import { Container } from '../../../ui';
import {
  currentScope,
  isMarketingPath,
  isPlansOrPaymentPlanPath,
  PRICING_PATH,
  phCapture,
  scrollToTop,
} from '../../../utils';
import { isHomePath, isProfilePath } from '../../../utils/site/domain';
import { IpStatusBar } from '../../common/IpStatusBar/IpStatusBar';
import { Link } from '../../common/Link/Link';
import { SubscriptionLinkWidget } from '../../subscription/SubscriptionLinkWidget/SubscriptionLinkWidget';
import { SupportButton } from '../SupportWidget/SupportButton';
import { AuthButtons } from './AuthButtons';
import { dropIn } from './dropIn';
import { LanguageSwitcher } from './LanguageSwitcher';
import { MobileDrawer } from './MobileDrawer';
import { OfferMenu } from './OfferMenu';
import { ToolsMenu } from './ToolsMenu';

const navItemBaseClass =
  'text-base transition-colors duration-300 cursor-pointer bg-transparent border-none p-0';

export function Header() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { authUser, tgUser } = useAuthStore();
  const { platformType, isMobileTma } = usePlatformStore();
  const { theme } = useTheme();
  const remnawaveApi = useRemnawaveApi();
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [isRu, setIsRu] = useState(false);

  const isLanding = isMarketingPath(pathname);
  const isProfile = isProfilePath(pathname);
  const isTelegram = platformType === 'telegram';
  const hideAuthButtons = isPlansOrPaymentPlanPath(pathname);
  const overHero = isHomePath(pathname) && !scrolled;
  const navItemClass = `${navItemBaseClass} ${overHero ? 'text-white' : 'text-foreground'}`;
  const navLinkClass = `${navItemClass} hover:underline`;

  useEffect(() => {
    setIsRu(currentScope() === 'ru');
  }, []);

  useEffect(() => {
    if (platformType !== 'telegram' || !tgUser?.id) return;

    remnawaveApi
      .getMyTelegramPhoto()
      .then(({ photoUrl: url }) => setPhotoUrl(url))
      .catch(() => {});
  }, [platformType, tgUser?.id, remnawaveApi.getMyTelegramPhoto]);

  useEffect(() => {
    const root = document.getElementById('root');
    const onScroll = () => setScrolled(window.scrollY > 0 || (root?.scrollTop ?? 0) > 0);
    window.addEventListener('scroll', onScroll, { passive: true });
    root?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      root?.removeEventListener('scroll', onScroll);
    };
  }, []);

  const getLink = () => {
    if (!authUser && platformType === 'telegram') return pathname;
    return '/';
  };

  const logoNode =
    platformType === 'telegram' && photoUrl ? (
      <Avatar size='sm' className='size-13'>
        <Avatar.Image alt={tgUser?.first_name ?? 'User'} width={52} height={52} src={photoUrl} />
        <Avatar.Fallback>{tgUser?.first_name?.[0] ?? 'U'}</Avatar.Fallback>
      </Avatar>
    ) : theme === 'dark' || platformType === 'telegram' ? (
      <LogoDark aria-label={t('header.logoAlt')} className={'rounded-4xl'} width={52} height={52} />
    ) : (
      <Logo aria-label={t('header.logoAlt')} className={'rounded-4xl'} width={52} height={52} />
    );

  const inner = (
    <div className='flex items-center justify-between gap-0 lg:gap-24 min-h-15'>
      <Link
        href={getLink()}
        onClick={scrollToTop}
        className={'flex items-center justify-center gap-2'}
      >
        {logoNode}
        <span
          className={`block font-primary font-extrabold text-xl transition-colors duration-300 ${overHero ? 'text-white' : 'text-foreground'}`}
        >
          JungleVPN
        </span>
      </Link>

      {isLanding && (
        <nav className='hidden lg:flex items-center gap-6'>
          <Link
            href={PRICING_PATH}
            className={navLinkClass}
            onClick={() => {
              phCapture('landing_pricing_link_clicked');
              scrollToTop();
            }}
          >
            {t('header.nav.pricing')}
          </Link>
          <OfferMenu triggerClassName={navItemClass} />
          <ToolsMenu triggerClassName={navItemClass} />
        </nav>
      )}

      {/* Desktop controls */}
      <div
        className={`${isLanding ? 'hidden lg:flex' : ''} flex items-center justify-between gap-2 ml-auto rtl:ml-0`}
      >
        {isProfile && <SubscriptionLinkWidget />}
        {!isLanding && !hideAuthButtons && <SupportButton />}
        {!isRu && !isTelegram && !hideAuthButtons && <LanguageSwitcher />}
        {platformType === 'web' && (!hideAuthButtons || authUser) && <AuthButtons />}
      </div>
      {/* Mobile: hamburger only */}
      {platformType === 'web' && isLanding && (
        <div className={'flex lg:hidden items-center gap-2'}>
          {!isLanding && <SubscriptionLinkWidget />}
          <MobileDrawer overHero={overHero} />
        </div>
      )}
    </div>
  );

  const wrapperClass = () => {
    if (isMobileTma) {
      return 'sticky top-0 z-50 shrink-0 py-3 mt-24';
    }

    if (isTelegram) {
      return 'relative';
    }

    return `w-full sticky -top-5 z-50 -mb-[84px] transition-[background-color,box-shadow] duration-300 ${overHero ? 'bg-transparent' : 'bg-white'} ${scrolled ? 'shadow-lg' : 'shadow-none'}`;
  };

  return (
    <motion.div className={wrapperClass()} {...dropIn}>
      {!isTelegram && <IpStatusBar />}
      <header className={`w-full transition-all duration-300 ${!isLanding ? 'shadow-none ' : ''} `}>
        <Container>{inner}</Container>
      </header>
    </motion.div>
  );
}
