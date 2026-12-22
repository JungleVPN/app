import { Button, Input, Label, TextField } from '@heroui/react';
import { type KeyboardEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Paragraph } from '../../../../ui';
import { hapticSuccess } from '../../../../utils/browser/haptics';
import { checkoutErrorKey } from '../utils/checkoutErrors';
import { AppliedPromoChip } from './AppliedPromoChip';

interface PromoCodeFieldProps<Promo extends { code: string }> {
  /** Asks the provider's backend what the code does; rejects when it can't be used. */
  check: (promoCode: string) => Promise<Promo>;
  applied: Promo | null;
  promoRejected: boolean;
  onApplyChange: (promo: Promo | null) => void;
}

/**
 * The promo code field. A code is checked against the plan before it counts,
 * so the payer knows their discount before the checkout opens with it. Once
 * applied, the code shows as a chip the payer can remove, and the order
 * summary shows what it does.
 */
export function PromoCodeField<Promo extends { code: string }>({
  check,
  applied,
  promoRejected,
  onApplyChange,
}: PromoCodeFieldProps<Promo>) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const promoCode = value.trim();

  useEffect(() => {
    if (promoRejected) setValue('');
  }, [promoRejected]);

  const edit = (next: string) => {
    setValue(next);
    setError(null);
  };

  const remove = () => {
    setValue('');
    onApplyChange(null);
  };

  const apply = async () => {
    if (!promoCode || isPending) return;

    setIsPending(true);
    setError(null);
    try {
      onApplyChange(await check(promoCode));
      hapticSuccess();
    } catch (caught) {
      setError(t(checkoutErrorKey(caught)));
    } finally {
      setIsPending(false);
    }
  };

  // Enter applies the code rather than submitting the checkout form this field sits in.
  const applyOnEnter = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    void apply();
  };

  if (applied) return <AppliedPromoChip code={applied.code} onRemove={remove} />;

  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-end gap-2'>
        <TextField className='flex-1' name='promo-code' value={value} onChange={edit}>
          <Label>{t('whopCheckout.promo_code')}</Label>
          <Input autoComplete='off' variant={'secondary'} onKeyDown={applyOnEnter} />
        </TextField>
        <Button isDisabled={!promoCode} isPending={isPending} variant='secondary' onPress={apply}>
          {t('whopCheckout.promo_apply')}
        </Button>
      </div>
      {error && <Paragraph role='alert'>{error}</Paragraph>}
    </div>
  );
}
