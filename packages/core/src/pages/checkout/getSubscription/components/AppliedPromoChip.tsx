import { Button, Chip } from '@heroui/react';
import { IconTag, IconX } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

interface AppliedPromoChipProps {
  code: string;
  onRemove: () => void;
}

/** The applied promo code, which the payer can discard. */
export function AppliedPromoChip({ code, onRemove }: AppliedPromoChipProps) {
  const { t } = useTranslation();

  return (
    <Chip
      className='w-full gap-1.5 border border-accent/30 rounded-4xl justify-center py-2 ps-3 pe-1.5'
      color='default'
      variant='soft'
    >
      <IconTag aria-hidden size={18} stroke={2} />
      <Chip.Label className='font-semibold text-center'>{code}</Chip.Label>
      <Button
        isIconOnly
        aria-label={t('whopCheckout.promo_remove')}
        className='size-6 min-w-0 bg-transparent p-0 text-current'
        size='sm'
        variant='ghost'
        onPress={onRemove}
      >
        <IconX aria-hidden size={16} stroke={2} />
      </Button>
    </Chip>
  );
}
