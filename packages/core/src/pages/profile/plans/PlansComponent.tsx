import { Button, Chip, Spinner, Tabs } from '@heroui/react';
import { IconCreditCard } from '@tabler/icons-react';
import { SubscriptionPlanDto } from '@workspace/types';
import { Key } from 'react';
import { useTranslation } from 'react-i18next';
import { FeaturesCard, LoadError } from '../../../components';
import StarIcon from '../../../assets/icons/telegram-star-icon.svg?react';
import { loadPlans } from '../../../hooks';
import { usePlansStatus, useTermsStore } from '../../../stores';
import { Block, Page, Paragraph } from '../../../ui';
import { formatPlanAmounts } from '../../../utils';
import { formatPeriod } from '../../../utils/payment/planPricing';

/** How a Telegram user can pay for a plan; the web has no choice to offer. */
export type PlanPaymentMethod = 'yookassa' | 'stars';

interface PlansComponentProps {
  data: SubscriptionPlanDto[];
  /** Set (with `onPaymentMethodChange`) to show the method tabs above the plans. */
  paymentMethod?: PlanPaymentMethod;
  onPaymentMethodChange?: (method: PlanPaymentMethod) => void;
  /** Shows the terms consent under the button, when paying starts from this page. */
  showTerms?: boolean;
  error?: string | null;
  activePeriod: number;
  onSubmit: () => void;
  handleSelectionChange: (key: Key) => void;
}

export const PlansComponent = (props: PlansComponentProps) => {
  const { t } = useTranslation();
  const {
    data,
    activePeriod,
    paymentMethod,
    onPaymentMethodChange,
    showTerms,
    error,
    onSubmit,
    handleSelectionChange,
  } = props;
  const plansStatus = usePlansStatus();
  const { open: openTerms } = useTermsStore();

  if (plansStatus === 'error')
    return <LoadError reason='failed_to_load_plans' onRetry={loadPlans} />;

  return (
    <Page title={t('plans.pageTitle')}>
      <Block
        className='rounded-4xl p-2'
        variant={'default'}
        description={t('plans.pageDescription')}
      >
        {paymentMethod && onPaymentMethodChange && (
          <Tabs
            className='mb-2 w-full'
            selectedKey={paymentMethod}
            onSelectionChange={(key) => onPaymentMethodChange(key as PlanPaymentMethod)}
          >
            <Tabs.ListContainer>
              <Tabs.List aria-label={t('payment.selectMethodHeading')} className='w-full'>
                <Tabs.Tab id='yookassa' className='w-full gap-2'>
                  <IconCreditCard size={18} stroke={1.5} aria-hidden='true' />
                  {t('payment.methodYookassa')}
                  <Tabs.Indicator />
                </Tabs.Tab>
                <Tabs.Tab id='stars' className='w-full gap-2'>
                  <StarIcon className='size-4' aria-hidden='true' />
                  {t('payment.methodStars')}
                  <Tabs.Indicator />
                </Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>
          </Tabs>
        )}
        {data.length === 0 ? (
          <div className='flex justify-center p-8'>
            <Spinner color='accent' size='lg' />
          </div>
        ) : (
          <Tabs
            orientation='vertical'
            selectedKey={activePeriod !== null ? String(activePeriod) : undefined}
            onSelectionChange={handleSelectionChange}
            className='w-full'
          >
            <Tabs.ListContainer className='w-full'>
              <Tabs.List
                aria-label={t('plans.tabsAriaLabel')}
                className='w-full gap-2 p-0 rounded-4xl'
              >
                {data.map((plan) => {
                  const amounts = formatPlanAmounts(plan.planPricing);
                  const label = formatPeriod(plan.days, t);

                  return (
                    <Tabs.Tab
                      key={plan.days}
                      id={String(plan.days)}
                      className='h-auto w-full rounded-2xl px-4 py-3 text-start'
                    >
                      <div className='flex w-full items-center justify-between'>
                        <div className='flex flex-col gap-1'>
                          <div className='flex items-center gap-2'>
                            <span className='font-semibold'>{label}</span>
                            {amounts.discountPercent > 0 && (
                              <Chip color='accent' size='sm' variant='soft'>
                                <Chip.Label>-{amounts.discountPercent}%</Chip.Label>
                              </Chip>
                            )}
                          </div>
                          {amounts.hasDiscount && (
                            <div className='flex items-center gap-1.5 text-sm text-muted'>
                              <span>{amounts.total}</span>
                              <span className='line-through'>{amounts.fullTotal}</span>
                            </div>
                          )}
                        </div>
                        <div className='text-end'>
                          <div className='text-lg font-bold text-primary'>{amounts.monthly}</div>
                          <div className='text-xs text-muted'>{t('plans.perMonth')}</div>
                        </div>
                      </div>
                      <Tabs.Indicator />
                    </Tabs.Tab>
                  );
                })}
              </Tabs.List>
            </Tabs.ListContainer>

            {data.map((plan) => (
              <Tabs.Panel key={plan.days} id={String(plan.days)} className='hidden'>
                {null}
              </Tabs.Panel>
            ))}
          </Tabs>
        )}
        <Button
          fullWidth
          size='lg'
          className='mt-4'
          onPress={onSubmit}
          isDisabled={data.length === 0}
        >
          {t('plans.continueButton')}
        </Button>
        {showTerms && (
          <Paragraph>
            {t('terms.paymentConsentLead')}
            <button
              className='cursor-pointer underline underline-offset-2'
              type='button'
              onClick={openTerms}
            >
              {t('terms.paymentLinkLabel')}
            </button>
          </Paragraph>
        )}
        {error && <Paragraph>{error}</Paragraph>}
      </Block>
      <div className={'mt-4'}>
        <FeaturesCard title={t('common.features.title')} />
      </div>
    </Page>
  );
};
