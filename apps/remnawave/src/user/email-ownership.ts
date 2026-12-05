import { ConflictException } from '@nestjs/common';

type EmailOwner = { telegramId?: number | null };

type TelegramClaim = {
  email: string;
  telegramId: number;
  verifiedEmail?: string;
};

const sameEmail = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export const emailInUse = (): ConflictException =>
  new ConflictException({
    code: 'email_in_use',
    message: 'This email belongs to another account.',
  });

export function assertTelegramMayClaim(owner: EmailOwner, claim: TelegramClaim): void {
  if (owner.telegramId === claim.telegramId) return;

  if (owner.telegramId != null) {
    throw new ConflictException({
      code: 'email_linked_to_other_telegram',
      message: 'This email is linked to another Telegram account.',
    });
  }

  if (claim.verifiedEmail && sameEmail(claim.verifiedEmail, claim.email)) return;

  throw new ConflictException({
    code: 'email_verification_required',
    message: 'Confirm this email with a login code to link it to Telegram.',
  });
}
