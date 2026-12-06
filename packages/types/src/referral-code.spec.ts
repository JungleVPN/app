/**
 * Security tests for referral code generation and decoding.
 *
 * The referral code is an HMAC-SHA256-signed token that binds the inviterId to
 * a server secret. This prevents a caller from forging an inviterId by encoding
 * an arbitrary id without knowing the secret — the same principle used in
 * apps/payments where userId is derived from HMAC-validated Telegram initData
 * rather than from client-supplied route params.
 *
 * Panel v3 keys users by a numeric id, so codes now carry an integer; codes
 * minted before the migration encoded a uuid and must fail closed.
 */

import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decodeReferralCode, generateReferralCode } from './referral-code';

const SECRET = 'test-secret-value';
const OTHER_SECRET = 'different-secret';
const VALID_USER_ID = 4821;
const OTHER_USER_ID = 1337;
const LEGACY_UUID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const TELEGRAM_START_PARAMETER = /^[A-Za-z0-9_-]{1,64}$/;

const dotFormatCode = (value: string, secret: string): string => {
  const encoded = Buffer.from(value).toString('base64url');
  const signature = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
};

describe('generateReferralCode / decodeReferralCode', () => {
  it('roundtrips: a code generated with the correct secret decodes back to the original user id', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    expect(decodeReferralCode(code, SECRET)).toBe(VALID_USER_ID);
  });

  it('rejects a code verified with a different secret', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    expect(decodeReferralCode(code, OTHER_SECRET)).toBeNull();
  });

  it('rejects a legacy unsigned code (bare base64url with no dot)', () => {
    const legacy = Buffer.from(String(VALID_USER_ID)).toString('base64url');
    expect(decodeReferralCode(legacy, SECRET)).toBeNull();
  });

  it('rejects a code with a tampered user id but valid structure', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    const tampered = code.replace(String(VALID_USER_ID), String(OTHER_USER_ID));
    expect(tampered).not.toBe(code);
    expect(decodeReferralCode(tampered, SECRET)).toBeNull();
  });

  it('rejects a dot-format code with a tampered user id', () => {
    const [, sig] = dotFormatCode(String(VALID_USER_ID), SECRET).split('.');
    const tampered = `${Buffer.from(String(OTHER_USER_ID)).toString('base64url')}.${sig}`;
    expect(decodeReferralCode(tampered, SECRET)).toBeNull();
  });

  it('rejects a code whose signature has been truncated', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    const truncated = code.slice(0, -4);
    expect(decodeReferralCode(truncated, SECRET)).toBeNull();
  });

  it('rejects a code where a non-numeric string was encoded', () => {
    // Attacker forges a code but puts an arbitrary string instead of a user id.
    // The signature is valid (attacker controls both sides), but the integer
    // format check rejects it.
    const forged = generateReferralCode('not-an-id' as unknown as number, SECRET);
    expect(decodeReferralCode(forged, SECRET)).toBeNull();
  });

  it('rejects a legacy v2 code that encoded a uuid, even when correctly signed', () => {
    // Codes minted before the panel v3 migration carry a uuid. They must fail
    // closed rather than resolve to some unrelated user.
    const legacyCode = dotFormatCode(LEGACY_UUID, SECRET);
    expect(decodeReferralCode(legacyCode, SECRET)).toBeNull();
  });

  it('returns null for an empty string', () => {
    expect(decodeReferralCode('', SECRET)).toBeNull();
  });

  it('returns null for a blank secret (misconfigured env)', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    expect(decodeReferralCode(code, '')).toBeNull();
  });

  it('rejects every code when the secret is blank, even one signed with the blank secret', () => {
    const code = generateReferralCode(VALID_USER_ID, '');
    expect(decodeReferralCode(code, '')).toBeNull();
  });

  it('two different user ids produce different codes under the same secret', () => {
    const code1 = generateReferralCode(VALID_USER_ID, SECRET);
    const code2 = generateReferralCode(OTHER_USER_ID, SECRET);
    expect(code1).not.toBe(code2);
  });
});

describe('referral codes in Telegram /start links', () => {
  it.each([
    1,
    7,
    OTHER_USER_ID,
    VALID_USER_ID,
    123_456,
    Number.MAX_SAFE_INTEGER,
  ])('makes a start parameter Telegram accepts for user %i', (userId) => {
    const startParameter = `ref_${generateReferralCode(userId, SECRET)}`;
    expect(startParameter).toMatch(TELEGRAM_START_PARAMETER);
  });

  it('still accepts a code in the earlier dot format, so ?ref= links already shared keep working', () => {
    const code = dotFormatCode(String(VALID_USER_ID), SECRET);
    expect(decodeReferralCode(code, SECRET)).toBe(VALID_USER_ID);
  });

  it('rejects a dot-format code signed with another secret', () => {
    const code = dotFormatCode(String(VALID_USER_ID), OTHER_SECRET);
    expect(decodeReferralCode(code, SECRET)).toBeNull();
  });

  it('rejects a code whose user id is not a whole number', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    const forged = code.replace(String(VALID_USER_ID), '4821.5');
    expect(decodeReferralCode(forged, SECRET)).toBeNull();
  });

  it('rejects a valid code with extra text in front of it', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    expect(decodeReferralCode(`x${code}`, SECRET)).toBeNull();
  });

  it('rejects a valid code with extra text after it', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    expect(decodeReferralCode(`${code}~`, SECRET)).toBeNull();
  });

  it('rejects a signed dot-format code whose id is not written in plain digits', () => {
    const code = dotFormatCode('1e3', SECRET);
    expect(decodeReferralCode(code, SECRET)).toBeNull();
  });

  it('rejects a signed code whose id is too large to be a safe integer', () => {
    const code = generateReferralCode(1e20, SECRET);
    expect(decodeReferralCode(code, SECRET)).toBeNull();
  });

  it('is the user id and an 8-character signature', () => {
    expect(generateReferralCode(846, SECRET)).toMatch(/^846_[A-Za-z0-9_-]{8}$/);
  });

  it('rejects a code whose short signature has one character changed', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    const last = code.at(-1);
    const changed = `${code.slice(0, -1)}${last === 'A' ? 'B' : 'A'}`;
    expect(decodeReferralCode(changed, SECRET)).toBeNull();
  });

  it('rejects a code with signature characters added to the end', () => {
    const code = generateReferralCode(VALID_USER_ID, SECRET);
    expect(decodeReferralCode(`${code}A`, SECRET)).toBeNull();
  });

  it('rejects a dot-format code whose signature was cut short', () => {
    const code = dotFormatCode(String(VALID_USER_ID), SECRET);
    const dot = code.indexOf('.');
    expect(decodeReferralCode(code.slice(0, dot + 9), SECRET)).toBeNull();
  });
});
