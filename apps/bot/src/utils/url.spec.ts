import { generateReferralCode } from '@workspace/types/referral-code';
import { describe, expect, it } from 'vitest';
import { decodeStartPayload } from './url';

const SECRET = 'test-secret-value';
const OTHER_SECRET = 'different-secret';
const VALID_USER_ID = 4821;

describe('decodeStartPayload', () => {
  it('keeps a validly signed ref_ code as the referral, so it can be verified again downstream', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    const result = decodeStartPayload(`ref_${code}`, SECRET);
    expect(result).toEqual({ type: 'referral', value: code });
  });

  it('returns referral with null value when the ref_ code has no signature', () => {
    const unsignedCode = Buffer.from(String(VALID_USER_ID)).toString('base64url');
    const result = decodeStartPayload(`ref_${unsignedCode}`, SECRET);
    expect(result).toEqual({ type: 'referral', value: null });
  });

  it('returns referral with null value when the ref_ code was signed with the wrong secret', () => {
    const code = generateReferralCode(VALID_USER_ID, OTHER_SECRET);
    const result = decodeStartPayload(`ref_${code}`, SECRET);
    expect(result).toEqual({ type: 'referral', value: null });
  });

  it('still handles ad codes without touching the secret', () => {
    const result = decodeStartPayload('adCode_PROMO42', SECRET);
    expect(result).toEqual({ type: 'ad', value: 'PROMO42' });
  });

  it('returns null for an unrecognised payload prefix', () => {
    expect(decodeStartPayload('unknown_payload', SECRET)).toBeNull();
  });
});
