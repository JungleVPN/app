import { createHmac, timingSafeEqual } from 'node:crypto';

const USER_ID_PATTERN = /^[0-9]+$/;
const CODE_PATTERN = /^([0-9]+)_([A-Za-z0-9_-]+)$/;
const SIGNATURE_LENGTH = 8;

type SignedParts = {
  signed: string;
  signature: string;
  userId: string;
  signatureLength?: number;
};

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function generateReferralCode(userId: number, secret: string): string {
  return `${userId}_${sign(String(userId), secret).slice(0, SIGNATURE_LENGTH)}`;
}

function splitCode(code: string): SignedParts | null {
  const match = CODE_PATTERN.exec(code);
  if (match) {
    return {
      signed: match[1],
      signature: match[2],
      userId: match[1],
      signatureLength: SIGNATURE_LENGTH,
    };
  }

  const dotIdx = code.lastIndexOf('.');
  if (dotIdx === -1) return null;

  const signed = code.slice(0, dotIdx);
  return {
    signed,
    signature: code.slice(dotIdx + 1),
    userId: Buffer.from(signed, 'base64url').toString('utf-8'),
  };
}

function signatureMatches(
  { signed, signature, signatureLength }: SignedParts,
  secret: string,
): boolean {
  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(signed, secret).slice(0, signatureLength));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function decodeReferralCode(code: string, secret: string): number | null {
  if (!secret) return null;
  const parts = splitCode(code);
  if (!parts || !signatureMatches(parts, secret)) return null;
  if (!USER_ID_PATTERN.test(parts.userId)) return null;

  const userId = Number(parts.userId);
  return Number.isSafeInteger(userId) ? userId : null;
}
