import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type ChannelSubscriptionDto,
  isPayFirst,
  parsePayFirstPercent,
  publicChannelUsername,
} from '@workspace/types';
import { Api } from 'grammy';

const MEMBER_STATUSES: ReadonlySet<string> = new Set(['creator', 'administrator', 'member']);
/** Signup waits on this answer, so a slow Telegram must give up early. */
const TELEGRAM_TIMEOUT_SECONDS = 5;

/**
 * The channel a new trial user must join before the account is created.
 * Pay-first newcomers get no trial and are never asked.
 *
 * The bot has to be an admin of the channel. When membership cannot be read,
 * the user is let through so that an outage never stops all signups.
 */
@Injectable()
export class ChannelGateService {
  private readonly logger = new Logger(ChannelGateService.name);

  constructor(private readonly config: ConfigService) {}

  async requirementFor(telegramId: number): Promise<ChannelSubscriptionDto> {
    const channelUrl = this.config.get<string>('TELEGRAM_CHANNEL_URL', '');
    const username = publicChannelUsername(channelUrl);
    const percent = parsePayFirstPercent(this.config.get<string>('PUBLIC_PAY_FIRST_PERCENT'));

    this.logger.debug(username);
    this.logger.debug(percent);
    this.logger.debug(isPayFirst(telegramId, percent));
    if (!username || isPayFirst(telegramId, percent)) return { required: false };
    if (await this.isSubscribed(`@${username}`, telegramId)) return { required: false };
    return { required: true, channelUrl };
  }

  private async isSubscribed(chatId: string, telegramId: number): Promise<boolean> {
    const api = new Api(this.config.getOrThrow<string>('TELEGRAM_BOT_TOKEN'), {
      timeoutSeconds: TELEGRAM_TIMEOUT_SECONDS,
    });

    try {
      const member = await api.getChatMember(chatId, telegramId);
      if (member.status === 'restricted') return member.is_member;
      return MEMBER_STATUSES.has(member.status);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      this.logger.error(`Cannot check ${chatId} membership of ${telegramId}: ${reason}`);
      return true;
    }
  }
}
