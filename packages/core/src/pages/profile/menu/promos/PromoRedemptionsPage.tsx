import { Spinner } from '@heroui/react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useBackButton, useNavigation } from '../../../../hooks';
import { useAuthStoreInfo, useNavbarStore } from '../../../../stores';
import { Block, Page, Paragraph } from '../../../../ui';
import { isAdminUser } from '../../../../utils';
import { usePromosAdmin } from './usePromosAdmin';

export default function PromoRedemptionsPage() {
  const { t } = useTranslation();
  const navigate = useNavigation();
  const { tgUser, authUser } = useAuthStoreInfo();
  const isAdmin = isAdminUser(tgUser, authUser);
  const { setNavbarVisible } = useNavbarStore();
  const { promos, isLoading, loadError } = usePromosAdmin();

  useEffect(() => {
    setNavbarVisible(false);
    return () => setNavbarVisible(true);
  }, [setNavbarVisible]);

  useBackButton(() => navigate(-1));

  useEffect(() => {
    if (!isAdmin) void navigate(-1);
  }, [isAdmin, navigate]);

  if (!isAdmin) return null;

  const byRedemptions = [...promos].sort((a, b) => b.redemptionCount - a.redemptionCount);

  return (
    <Page title={t('promosAdmin.redemptionsPage.title')} subtitle={t('promosAdmin.redemptionsPage.subtitle')}>
      {isLoading ? (
        <div className='flex min-h-30 items-center justify-center py-8'>
          <Spinner color='accent' size='md' />
        </div>
      ) : loadError ? (
        <Paragraph className='text-danger'>
          {t('promosAdmin.loadFailed')}: {loadError}
        </Paragraph>
      ) : byRedemptions.length === 0 ? (
        <Paragraph>{t('promosAdmin.empty')}</Paragraph>
      ) : (
        <Block>
          <ul className='m-0 flex w-full list-none flex-col p-0'>
            {byRedemptions.map((promo) => (
              <li
                key={promo.code}
                className='flex items-center justify-between gap-4 border-b border-separator px-4 py-3 last:border-b-0'
              >
                <span className='font-mono text-sm font-medium'>{promo.code}</span>
                <span className='text-sm text-muted'>
                  {t('promosAdmin.redemptions')}: {promo.redemptionCount} /{' '}
                  {promo.maxRedemptions ?? t('promosAdmin.unlimited')}
                </span>
              </li>
            ))}
          </ul>
        </Block>
      )}
    </Page>
  );
}
