import { createHmac, timingSafeEqual } from 'node:crypto';

const USER_ID_PATTERN = /^[0-9]+$/;

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function generateReferralCode(userId: number, secret: string): string {
  const encoded = Buffer.from(String(userId)).toString('base64url');
  return `${encoded}.${sign(encoded, secret)}`;
}

export function decodeReferralCode(code: string, secret: string): number | null {
  if (!secret) return null;
  try {
    const dotIdx = code.lastIndexOf('.');
    if (dotIdx === -1) return null;

    const encoded = code.slice(0, dotIdx);
    const sig = code.slice(dotIdx + 1);

    const expectedSig = sign(encoded, secret);
    const sigBuf = Buffer.from(sig, 'base64url');
    const expectedBuf = Buffer.from(expectedSig, 'base64url');
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) return null;

    const decoded = Buffer.from(encoded, 'base64url').toString('utf-8');
    if (!USER_ID_PATTERN.test(decoded)) return null;

    const userId = Number(decoded);
    return Number.isSafeInteger(userId) ? userId : null;
  } catch {
    return null;
  }
}
