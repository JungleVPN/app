import { Button, Spinner } from '@heroui/react';
import { IconListNumbers, IconPlus } from '@tabler/icons-react';
import type { AdminPromoDto } from '@workspace/types';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBackButton, useNavigation } from '../../../../hooks';
import { useAppRoutes } from '../../../../runtime';
import { useAuthStoreInfo, useNavbarStore } from '../../../../stores';
import { Block, Page, Paragraph } from '../../../../ui';
import { isAdminUser } from '../../../../utils';
import { DeactivatePromoDialog } from './DeactivatePromoDialog';
import { PromoCard } from './PromoCard';
import { PromoForm } from './PromoForm';
import { usePromosAdmin } from './usePromosAdmin';

type Editing = { mode: 'closed' } | { mode: 'new' } | { mode: 'edit'; promo: AdminPromoDto };

export default function PromosAdminPage() {
  const { t } = useTranslation();
  const navigate = useNavigation();
  const { profilePromosPath } = useAppRoutes();
  const { tgUser, authUser } = useAuthStoreInfo();
  const isAdmin = isAdminUser(tgUser, authUser);
  const { setNavbarVisible } = useNavbarStore();
  const { promos, isLoading, loadError, create, update } = usePromosAdmin();
  const [editing, setEditing] = useState<Editing>({ mode: 'closed' });
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [pendingDeactivation, setPendingDeactivation] = useState<AdminPromoDto | null>(null);

  useEffect(() => {
    setNavbarVisible(false);
    return () => setNavbarVisible(true);
  }, [setNavbarVisible]);

  useBackButton(() => (editing.mode === 'closed' ? navigate(-1) : setEditing({ mode: 'closed' })));

  useEffect(() => {
    if (!isAdmin) void navigate(-1);
  }, [isAdmin, navigate]);

  if (!isAdmin) return null;

  if (editing.mode !== 'closed') {
    return (
      <Page title={t(editing.mode === 'new' ? 'promosAdmin.new' : 'promosAdmin.edit')}>
        <PromoForm
          promo={editing.mode === 'edit' ? editing.promo : null}
          onCancel={() => setEditing({ mode: 'closed' })}
          onSubmit={async (dto) => {
            if (editing.mode === 'edit') {
              const { code: _code, ...changes } = dto;
              await update(editing.promo.code, changes);
            } else {
              await create(dto);
            }
            setEditing({ mode: 'closed' });
          }}
        />
      </Page>
    );
  }

  const toggleActive = async (promo: AdminPromoDto, active: boolean) => {
    setToggleError(null);
    try {
      await update(promo.code, { active });
    } catch (err) {
      setToggleError(err instanceof Error ? err.message : t('promosAdmin.saveFailed'));
    }
  };

  return (
    <Page title={t('promosAdmin.pageTitle')} subtitle={t('promosAdmin.subtitle')}>
      <Block className='mb-4 flex flex-col'>
        <div className={'flex flex-col gap-2 p-2'}>
        <Button fullWidth variant='primary' onPress={() => setEditing({ mode: 'new' })}>
          <IconPlus size={18} stroke={2} />
          {t('promosAdmin.new')}
        </Button> 
        <Button
          fullWidth
          variant='secondary'
          onPress={() => void navigate(`${profilePromosPath}/redemptions`)}
        >
          <IconListNumbers size={18} stroke={2} />
          {t('promosAdmin.redemptionsPage.open')}
        </Button>
        </div>
      </Block>

      {isLoading ? (
        <div className='flex min-h-30 items-center justify-center py-8'>
          <Spinner color='accent' size='md' />
        </div>
      ) : loadError ? (
        <Paragraph className='text-danger'>
          {t('promosAdmin.loadFailed')}: {loadError}
        </Paragraph>
      ) : promos.length === 0 ? (
        <Paragraph>{t('promosAdmin.empty')}</Paragraph>
      ) : (
        <div className='flex w-full flex-col gap-3'>
          {toggleError && <Paragraph className='text-danger'>{toggleError}</Paragraph>}
          {promos.map((promo) => (
            <PromoCard
              key={promo.code}
              promo={promo}
              onToggleActive={(active) =>
                active || promo.redemptionCount === 0
                  ? void toggleActive(promo, active)
                  : setPendingDeactivation(promo)
              }
              onEdit={() => setEditing({ mode: 'edit', promo })}
            />
          ))}
        </div>
      )}
      <DeactivatePromoDialog
        isOpen={pendingDeactivation !== null}
        code={pendingDeactivation?.code ?? ''}
        redemptionCount={pendingDeactivation?.redemptionCount ?? 0}
        onCancel={() => setPendingDeactivation(null)}
        onConfirm={() => {
          if (pendingDeactivation) void toggleActive(pendingDeactivation, false);
          setPendingDeactivation(null);
        }}
      />
    </Page>
  );
}
