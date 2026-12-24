import { IconArrowRight } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useSubscriptionLinkDialogStore } from '../../../../stores';
import { FloatingButton } from '../../../../ui/FloatingButton';

export function ExtraDeviceBlock() {
  const { t } = useTranslation();
  const { setOpen, close } = useSubscriptionLinkDialogStore();

  const openDialog = () => {
    setOpen(true);

    return () => {
      close();
    };
  };

  return (
    <FloatingButton onPress={openDialog}>
      {t('devices.extraDevice.openButton')}
      <IconArrowRight size={20} stroke={2} className='rtl:-scale-x-100' />
    </FloatingButton>
  );
}
