import { AlertDialog, Button } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { Paragraph } from '../../../../ui';

type Props = {
  isOpen: boolean;
  code: string;
  redemptionCount: number;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Warns before switching off a promo that customers have already redeemed. */
export function DeactivatePromoDialog({ isOpen, code, redemptionCount, onConfirm, onCancel }: Props) {
  const { t } = useTranslation();

  return (
    <AlertDialog.Backdrop
      isDismissable
      isOpen={isOpen}
      variant='blur'
      onOpenChange={(open) => !open && onCancel()}
    >
      <AlertDialog.Container size='sm'>
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Icon status='warning' />
            <AlertDialog.Heading>{t('promosAdmin.deactivate.title', { code })}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>
            <Paragraph>{t('promosAdmin.deactivate.body', { count: redemptionCount })}</Paragraph>
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button slot='close' variant='tertiary'>
              {t('promosAdmin.deactivate.cancel')}
            </Button>
            <Button slot='close' variant='danger' onPress={onConfirm}>
              {t('promosAdmin.deactivate.confirm')}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
