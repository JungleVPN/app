import { StartPayload } from '@shared/user.types';
import { decodeReferralCode } from '@workspace/types/referral-code';

export function decodeAdCode(code: string) {
  return code.replace('adCode_', '');
}

export const decodeStartPayload = (payload: string, secret: string): StartPayload => {
  if (payload.startsWith('ref_')) {
    const code = payload.slice('ref_'.length);
    return {
      type: 'referral',
      value: decodeReferralCode(code, secret) === null ? null : code,
    };
  }

  if (payload.startsWith('adCode_')) {
    return {
      type: 'ad',
      value: decodeAdCode(payload),
    };
  }

  return null;
};
