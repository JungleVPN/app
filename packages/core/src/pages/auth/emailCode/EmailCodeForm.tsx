import { Button, InputOTP, REGEXP_ONLY_DIGITS } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { OTP_LENGTH } from './useEmailCode';

type EmailCodeFormProps = {
  otp: string;
  timer: number;
  loading: boolean;
  onOtpChange: (code: string) => Promise<void>;
  onResend: () => Promise<void>;
  onChangeEmail: () => void;
};

export function EmailCodeForm({
  otp,
  timer,
  loading,
  onOtpChange,
  onResend,
  onChangeEmail,
}: EmailCodeFormProps) {
  const { t } = useTranslation();

  return (
    <>
      <div className='flex w-full max-w-xs flex-col gap-2'>
        <InputOTP
          aria-label={t('a11y.otpCode')}
          autoComplete='one-time-code'
          inputMode='numeric'
          isDisabled={loading}
          maxLength={OTP_LENGTH}
          pattern={REGEXP_ONLY_DIGITS}
          value={otp}
          className={'justify-center'}
          onChange={(code) => void onOtpChange(code)}
        >
          <InputOTP.Group>
            <InputOTP.Slot index={0} />
            <InputOTP.Slot index={1} />
            <InputOTP.Slot index={2} />
          </InputOTP.Group>
          <InputOTP.Separator />
          <InputOTP.Group>
            <InputOTP.Slot index={3} />
            <InputOTP.Slot index={4} />
            <InputOTP.Slot index={5} />
          </InputOTP.Group>
        </InputOTP>
      </div>

      <div className='flex flex-col gap-1 mt-4'>
        <Button type='submit' fullWidth isDisabled={otp.length < OTP_LENGTH} isPending={loading}>
          {t('login.submit')}
        </Button>
        <Button isDisabled={timer > 0} variant='ghost' fullWidth onPress={() => void onResend()}>
          {timer > 0 ? t('confirm.resend_in', { timer }) : t('confirm.resend_otp')}
        </Button>
        <Button fullWidth variant='ghost' onPress={onChangeEmail}>
          {t('confirm.change_email')}
        </Button>
      </div>
    </>
  );
}
