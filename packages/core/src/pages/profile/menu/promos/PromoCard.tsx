import { Button, Card, Label, Switch } from '@heroui/react';
import { IconPencil } from '@tabler/icons-react';
import type { AdminPromoDto, PromoEffect } from '@workspace/types';
import { useTranslation } from 'react-i18next';

const effectSummary = (effect: PromoEffect): string =>
  effect.type === 'bonus_months'
    ? `+${effect.days} d`
    : effect.type === 'percentage'
      ? `−${effect.percent}%`
      : `−${effect.amount} ${effect.currency}`;

const formatDate = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

type Props = {
  promo: AdminPromoDto;
  onToggleActive: (active: boolean) => void;
  onEdit: () => void;
};

export function PromoCard({ promo, onToggleActive, onEdit }: Props) {
  const { t } = useTranslation();

  const rows: [string, string][] = [
    [t('promosAdmin.fields.effectType'), `${t(`promosAdmin.effect.${promo.effect.type}`)}: ${effectSummary(promo.effect)}`],
    [
      t('promosAdmin.fields.duration'),
      promo.duration === 'multiple_months'
        ? `${t('promosAdmin.duration.multiple_months')} (${promo.durationMonths})`
        : t(`promosAdmin.duration.${promo.duration}`),
    ],
    [t('promosAdmin.fields.planPeriods'), promo.planPeriods?.join(', ') ?? t('promosAdmin.allPlans')],
    [t('promosAdmin.fields.startsAt'), formatDate(promo.startsAt)],
    [t('promosAdmin.fields.endsAt'), formatDate(promo.endsAt)],
    [
      t('promosAdmin.redemptions'),
      `${promo.redemptionCount} / ${promo.maxRedemptions ?? t('promosAdmin.unlimited')}`,
    ],
    [t('promosAdmin.users'), String(promo.userCount)],
    [t('promosAdmin.fields.perUserLimit'), String(promo.perUserLimit)],
    [t('promosAdmin.fields.eligibility'), t(`promosAdmin.eligibility.${promo.eligibility}`)],
    [t('promosAdmin.fields.scope'), t(`promosAdmin.scope.${promo.scope}`)],
    [t('promosAdmin.fields.featured'), t(promo.featured ? 'promosAdmin.yes' : 'promosAdmin.no')],
  ];

  return (
    <Card className='w-full gap-0 p-0' variant={'secondary'}>
      <Card.Header className='px-4 py-3'>
        <Card.Title className='font-mono'>{promo.code}</Card.Title>
      </Card.Header>
      <Card.Content className='p-0'>
        <dl className='m-0 flex flex-col'>
          {rows.map(([key, value]) => (
            <div
              key={key}
              className='flex items-start justify-between gap-4 border-t border-separator px-4 py-3'
            >
              <dt className='text-sm text-muted'>{key}</dt>
              <dd className='m-0 text-right text-sm font-medium'>{value}</dd>
            </div>
          ))}
        </dl>
      </Card.Content>
      <Card.Footer className='flex items-center justify-between gap-3 border-t border-separator px-4 py-3'>
        <Switch
          aria-label={t('promosAdmin.fields.active')}
          isSelected={promo.active}
          onChange={onToggleActive}
        >
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          <Switch.Content>
            <Label>{t(promo.active ? 'promosAdmin.active' : 'promosAdmin.inactive')}</Label>
          </Switch.Content>
        </Switch>
        <Button variant='secondary' onPress={onEdit}>
          <IconPencil size={16} stroke={2} />
          {t('promosAdmin.edit')}
        </Button>
      </Card.Footer>
    </Card>
  );
}
