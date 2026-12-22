import { Button, Card, Chip, Spinner, Tabs } from '@heroui/react';
import { IconCreditCard } from '@tabler/icons-react';
import type { PromoEffect, SubscriptionPlanDto } from '@workspace/types';
import { Key } from 'react';
import { useTranslation } from 'react-i18next';
import StarIcon from '../../../assets/icons/telegram-star-icon.svg?react';
import { FeaturesCard, LoadError } from '../../../components';
import { loadPlans } from '../../../hooks';
import { usePlansStatus, usePlatformStore, useTermsStore } from '../../../stores';
import { Block, Page, Paragraph } from '../../../ui';
import { formatPlanAmounts, formatPlanPrice, planOffer } from '../../../utils';
import { hapticImpact } from '../../../utils/browser/haptics';
import { formatPeriod } from '../../../utils/payment/planPricing';
import { AppliedPromoChip } from '../../checkout/getSubscription/components/AppliedPromoChip';
import { CheckoutPromoCode } from '../../checkout/getSubscription/components/CheckoutPromoCode';
import { promoTotal } from './utils/promoTotal';

const POPULAR_PLAN_DAYS = 180;
const MONTHLY_PLAN_DAYS = 30;

/** How a Telegram user can pay for a plan; the web has no choice to offer. */
export type PlanPaymentMethod = 'yookassa' | 'stars';

interface PlansComponentProps {
  data: SubscriptionPlanDto[];
  /** Set (with `onPaymentMethodChange`) to show the method tabs above the plans. */
  paymentMethod?: PlanPaymentMethod;
  onPaymentMethodChange?: (method: PlanPaymentMethod) => void;
  /** Shows the terms consent under the button, when paying starts from this page. */
  showTerms?: boolean;
  /** Shows a "Have a promo?" button above the pay button that calls this. */
  onPromoPress?: () => void;
  /** The applied promo code, shown in place of the promo offers until discarded. */
  appliedPromo?: string;
  onPromoRemove?: () => void;
  /** What the applied promo does; a discount is taken off the price on the pay button. */
  promoEffect?: PromoEffect;
  /** Spins the pay button while the checkout is being started. */
  isPaying?: boolean;
  /** Names the selected plan's price on the pay button, for a first purchase. */
  showPriceOnButton?: boolean;
  /** Shows the storefront's featured promo below the plans, for a pay-first user. */
  showPromoBadge?: boolean;
  /** Makes the promo badge apply its code on press instead of offering to copy it. */
  onPromoBadgeApply?: (code: string) => Promise<void>;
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
    showPriceOnButton,
    showPromoBadge,
    onPromoBadgeApply,
    onPromoPress,
    appliedPromo,
    onPromoRemove,
    promoEffect,
    isPaying,
    error,
    onSubmit,
    handleSelectionChange,
  } = props;
  const plansStatus = usePlansStatus();
  const { open: openTerms } = useTermsStore();
  const { platformType } = usePlatformStore();
  const isTelegram = platformType === 'telegram';
  const monthlyPlan = data.find((plan) => plan.days === MONTHLY_PLAN_DAYS);
  const selectedPlan = data.find((plan) => plan.days === activePeriod);
  const chargedTotal = selectedPlan && promoTotal(selectedPlan.planPricing, promoEffect);
  const isDiscounted = Boolean(selectedPlan) && chargedTotal !== selectedPlan?.planPricing.total;
  const payLabel =
    selectedPlan && chargedTotal && (showPriceOnButton || isDiscounted)
      ? t('plans.payAmount', { price: formatPlanPrice(selectedPlan.planPricing, chargedTotal) })
      : t('plans.continueButton');

  if (plansStatus === 'error')
    return <LoadError reason='failed_to_load_plans' onRetry={loadPlans} />;

  const methodTabs = paymentMethod && onPaymentMethodChange && (
    <Tabs
      className='mb-2 w-full'
      selectedKey={paymentMethod}
      onSelectionChange={(key) => {
        hapticImpact('medium');
        onPaymentMethodChange(key as PlanPaymentMethod);
      }}
    >
      <Tabs.ListContainer>
        <Tabs.List aria-label={t('payment.selectMethodHeading')} className={`w-full`}>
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
  );

  const planList =
    data.length === 0 ? (
      <div className='flex justify-center p-8'>
        <Spinner color='accent' size='lg' />
      </div>
    ) : (
      <Tabs
        orientation='vertical'
        selectedKey={activePeriod !== null ? String(activePeriod) : undefined}
        onSelectionChange={(key) => {
          hapticImpact(Number(key) === POPULAR_PLAN_DAYS ? 'medium' : 'soft');
          handleSelectionChange(key);
        }}
        className='w-full'
      >
        <Tabs.ListContainer className='w-full'>
          <Tabs.List
            aria-label={t('plans.tabsAriaLabel')}
            className={`w-full gap-2 p-0 rounded-4xl`}
          >
            {data.map((plan) => {
              const { discountPercent } = formatPlanAmounts(plan.planPricing);
              const offer = planOffer(plan, monthlyPlan);
              const label = formatPeriod(plan.days, t);

              return (
                <Tabs.Tab
                  key={plan.days}
                  id={String(plan.days)}
                  className='h-auto w-full rounded-2xl px-4 py-3 text-start'
                >
                  <div className='flex w-full items-center justify-between gap-3'>
                    <div className='flex flex-col gap-1'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <span className='font-semibold'>{label}</span>
                        {discountPercent > 0 && (
                          <Chip color='accent' size='sm' variant='soft'>
                            <Chip.Label>-{discountPercent}%</Chip.Label>
                          </Chip>
                        )}
                        {plan.days === POPULAR_PLAN_DAYS && (
                          <Chip color='warning' size='sm' variant='soft'>
                            <Chip.Label>{t('plans.popular')}</Chip.Label>
                          </Chip>
                        )}
                      </div>
                      <div className='flex flex-wrap items-center gap-x-1.5 text-sm text-muted'>
                        <span>{offer.total}</span>
                        {offer.saving && (
                          <span className='text-success'>
                            {t('plans.save', { amount: offer.saving })}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className='shrink-0 text-end'>
                      <div className='text-lg font-bold text-primary'>{offer.monthly}</div>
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
    );

  const payButton = (
    <>
      {appliedPromo && onPromoRemove ? (
        <div className='mt-4 flex justify-center'>
          <AppliedPromoChip code={appliedPromo} onRemove={onPromoRemove} />
        </div>
      ) : (
        onPromoPress && (
          <Button fullWidth size='lg' variant={'outline'} className='mt-4' onPress={onPromoPress}>
            {t('plans.havePromo')}
          </Button>
        )
      )}
      <Button
        fullWidth
        size='lg'
        className={onPromoPress ? 'mt-2' : 'mt-4'}
        onPress={onSubmit}
        isPending={isPaying}
        isDisabled={data.length === 0}
      >
        {payLabel}
      </Button>
    </>
  );

  const termsConsent = showTerms && (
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
  );

  const promoBadge = showPromoBadge && !appliedPromo && (
    <CheckoutPromoCode onApply={onPromoBadgeApply} />
  );

  const errorMessage = error && <Paragraph>{error}</Paragraph>;

  if (isTelegram)
    return (
      <Page title={null}>
        <Card className='z-3' variant='secondary'>
          <Card.Content className='flex flex-col gap-4'>
            {methodTabs}
            {planList}
          </Card.Content>
        </Card>
        {promoBadge}
        {payButton}
        {termsConsent}
        {errorMessage}
      </Page>
    );

  return (
    <Page title={t('plans.pageTitle')}>
      <Block className='rounded-4xl p-2' variant={'default'}>
        {methodTabs}
        {planList}
        {promoBadge}
        {payButton}
        {termsConsent}
        {errorMessage}
      </Block>
      <div className={'mt-4'}>
        <FeaturesCard title={t('common.features.title')} />
      </div>
    </Page>
  );
};
