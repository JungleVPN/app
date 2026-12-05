import { Button, Chip, Description, FieldError, Form, Input, TextField } from '@heroui/react';
import { IconArrowRight, IconCheck, IconMail } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { LoadError, Loading } from '../../../components';
import { Block, Paragraph } from '../../../ui';
import { EmailCodeForm } from '../emailCode/EmailCodeForm';
import styles from './connectEmailPage.module.css';
import { useConnectEmail } from './useConnectEmail';

type CodeStepProps = Pick<
  ReturnType<typeof useConnectEmail>,
  | 'email'
  | 'otp'
  | 'error'
  | 'hasError'
  | 'isLoading'
  | 'resendTimer'
  | 'handleOtpChange'
  | 'handleResend'
  | 'handleChangeEmail'
>;

function CodeStep({
  email,
  otp,
  error,
  hasError,
  isLoading,
  resendTimer,
  handleOtpChange,
  handleResend,
  handleChangeEmail,
}: CodeStepProps) {
  const { t } = useTranslation();

  return (
    <Form
      className={'px-4 pt-2'}
      onSubmit={(e) => {
        e.preventDefault();
        void handleOtpChange(otp);
      }}
    >
      <Block className={'p-4'}>
        <div className='flex flex-col items-center gap-2'>
          <Paragraph>{t('connectEmailPage.code_title')}</Paragraph>
          <Description className='text-center'>
            {t('connectEmailPage.code_description')}
          </Description>
          <strong>{email}</strong>

          {hasError ? <Description className='text-center text-danger'>{error}</Description> : null}

          <EmailCodeForm
            otp={otp}
            timer={resendTimer}
            loading={isLoading}
            onOtpChange={handleOtpChange}
            onResend={handleResend}
            onChangeEmail={handleChangeEmail}
          />
        </div>
      </Block>
    </Form>
  );
}

export default function ConnectEmailPage() {
  const { t } = useTranslation();
  const connect = useConnectEmail();
  const {
    email,
    error,
    hasError,
    isLoading,
    isConnecting,
    connectFailed,
    retryConnect,
    handleEmailChange,
    handleSubmit,
  } = connect;

  if (isConnecting) return <Loading />;
  if (connectFailed) return <LoadError reason='connect_email_to_tg' onRetry={retryConnect} />;
  if (connect.step === 'code') return <CodeStep {...connect} />;

  const features = [
    t('connectEmailPage.feature_devices'),
    t('connectEmailPage.feature_traffic'),
    t('connectEmailPage.feature_support'),
  ];

  return (
    <Form className={'px-4 pt-2'}>
      <div className='flex max-w-5xl flex-col gap-3'>
        <div className='flex flex-col gap-2'>
          <Paragraph>{t('connectEmailPage.enter_email')}</Paragraph>
          <TextField isInvalid={hasError} isRequired name='email' id={'email'} type='email'>
            <div className='relative w-full'>
              <span className={styles.inputIcon}>
                <IconMail size={20} stroke={1.5} />
              </span>
              <Input
                autoComplete='email'
                className={styles.input}
                placeholder={t('connectEmailPage.email_placeholder')}
                value={email}
                variant='secondary'
                onChange={(v) => handleEmailChange(v.target.value)}
              />
            </div>

            {hasError ? (
              <FieldError>{error}</FieldError>
            ) : (
              <Description className={'ms-4'}>
                {t('connectEmailPage.email_description')}
              </Description>
            )}
          </TextField>
        </div>

        <Block className={'p-4'}>
          <div className={styles.orderSummary}>
            <Paragraph>{t('connectEmailPage.order_summary')}</Paragraph>

            <div className={styles.itemRow}>
              <div className={styles.itemLabel}>
                <div className='flex flex-col gap-0.5'>
                  <Paragraph>{t('connectEmailPage.item_name')}</Paragraph>
                  <Chip color='warning' size='sm' className={'w-fit'} variant='secondary'>
                    <Chip.Label>{t('connectEmailPage.discount')}</Chip.Label>
                  </Chip>
                </div>
              </div>
              <div className={styles.priceColumn}>
                <Paragraph>0 ₽</Paragraph>
              </div>
            </div>

            <div className={styles.divider} />

            <Button className={'w-full'} isPending={isLoading} type='submit' onClick={handleSubmit}>
              {t('connectEmailPage.submit_button')}
              <IconArrowRight size={20} stroke={2} className='rtl:-scale-x-100' />
            </Button>

            <div className='flex flex-col gap-4'>
              <Paragraph>{t('connectEmailPage.features_title')}</Paragraph>
              <div className={styles.featuresList}>
                {features.map((feature) => (
                  <div key={feature} className={styles.featureItem}>
                    <div className={styles.featureIcon}>
                      <IconCheck size={18} stroke={3} />
                    </div>
                    <Paragraph>{feature}</Paragraph>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Block>
      </div>
    </Form>
  );
}
