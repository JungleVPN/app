import { Button } from '@heroui/react';
import { AlertDialog } from '@heroui/react/alert-dialog';
import { useTranslation } from 'react-i18next';

type ChannelGateDialogProps = {
  isChecking: boolean;
  notSubscribed: boolean;
  join: () => void;
  check: () => void;
};

/** Stands between a trial newcomer and their account until they join the channel. */
export function ChannelGateDialog({
  isChecking,
  notSubscribed,
  join,
  check,
}: ChannelGateDialogProps) {
  const { t } = useTranslation();

  return (
    <AlertDialog.Backdrop isOpen isDismissable={false} isKeyboardDismissDisabled variant='blur'>
      <AlertDialog.Container size='sm'>
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Heading>{t('channelGate.title')}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>
            <p>{t('channelGate.description')}</p>
            {notSubscribed && (
              <p role='status' className='mt-2 text-danger'>
                {t('channelGate.notSubscribed')}
              </p>
            )}
          </AlertDialog.Body>
          <AlertDialog.Footer className='flex-col'>
            <Button fullWidth onPress={join}>
              {t('channelGate.join')}
            </Button>
            <Button fullWidth variant='secondary' isPending={isChecking} onPress={check}>
              {t('channelGate.check')}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
