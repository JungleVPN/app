import { Description, Form, Surface } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { Block, Heading } from '../../../../ui';
import { EmailCodeForm } from '../../emailCode/EmailCodeForm';
import { useConfirm } from './useConfirm';

export default function ConfirmPage() {
  const { t } = useTranslation();
  const {
    otp,
    timer,
    error,
    loading,
    handleOtpChange,
    handleSubmit,
    handleResend,
    handleChangeEmail,
  } = useConfirm();

  return (
    <Surface className='pt-24' variant='transparent'>
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <Block className={'p-4'}>
          <div className='flex flex-col gap-2 items-center justify-center'>
            <Heading className={'text-lg lg:text-2xl mb-2 text-center'}>
              {t('confirm.title')}
            </Heading>

            {error ? <Description className='text-center text-danger'>{error}</Description> : null}

            <EmailCodeForm
              otp={otp}
              timer={timer}
              loading={loading}
              onOtpChange={handleOtpChange}
              onResend={handleResend}
              onChangeEmail={handleChangeEmail}
            />
            <Description className='text-center text-xs'>{t('confirm.hint')}</Description>
          </div>
        </Block>
      </Form>
    </Surface>
  );
}
