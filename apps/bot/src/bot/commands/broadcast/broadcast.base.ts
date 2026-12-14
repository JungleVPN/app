import * as process from 'node:process';
import { BotContext } from '@bot/bot.types';
import { convertEntitiesToHtml } from '@bot/utils/utils';
import {
  audienceNeedsPaymentHistory,
  BroadcastAudience,
  DEFAULT_AUDIENCE,
  filterUsersByAudience,
  parseAudience,
} from '@broadcasts/broadcast-audience';
import { ButtonsDirective, parseBroadcastButtons } from '@broadcasts/broadcast-buttons';
import {
  BroadcastDto,
  BroadcastMessageDto,
  BroadcastsService,
} from '@broadcasts/broadcasts.service';
import { PaymentsService } from '@payments/payments.service';
import { RemnaService } from '@remna/remna.service';
import { mockBroadcastUserDto } from '@shared/mock-data';
import { UserDto } from '@workspace/types';
import { MessageEntity } from 'grammy/types';

// Telegram allows roughly 30 messages per second per bot. Stay at half so replies
// to users keep flowing while a broadcast is running.
export const BROADCAST_MAX_SENDS_PER_SECOND = 15;

export abstract class BroadcastBase {
  protected successCount = 0;
  protected failureCount = 0;
  protected errorMessages: string[] = [];

  private readonly BATCH_SIZE = BROADCAST_MAX_SENDS_PER_SECOND;
  private readonly DELAY_MS = 1050;

  protected constructor(
    protected readonly remnaService: RemnaService,
    protected readonly broadcastsService: BroadcastsService,
    protected readonly paymentsService: PaymentsService,
  ) {}

  protected async processBatch<T>(items: T[], processItem: (item: T) => Promise<void>) {
    const totalItems = items.length;

    for (let i = 0; i < totalItems; i += this.BATCH_SIZE) {
      const batch = items.slice(i, i + this.BATCH_SIZE);

      const promises = batch.map(async (item) => {
        try {
          await processItem(item);
          this.successCount++;
        } catch (e) {
          this.failureCount++;
        }
      });

      await Promise.allSettled(promises);

      if (i + this.BATCH_SIZE < totalItems) {
        await new Promise((resolve) => setTimeout(resolve, this.DELAY_MS));
      }
    }
  }

  protected isAdmin(fromId: number | undefined): boolean {
    return fromId === Number(process.env.TELEGRAM_ADMIN_ID);
  }

  protected parseBroadcastId(
    message: string,
    commandName: string,
  ): { broadcastId: number } | { error: string } {
    const regex = new RegExp(`\\/${commandName}\\s+(\\d+)`);
    const match = message.match(regex);

    if (!match) {
      return {
        error: `Invalid format. Use: <code>/${commandName} &lt;BROADCAST_ID&gt;</code>`,
      };
    }

    return { broadcastId: Number(match[1]) };
  }

  protected async fetchBroadcastWithMessages(
    ctx: BotContext,
    broadcastId: number,
  ): Promise<{ broadcast: BroadcastDto; messages: BroadcastMessageDto[] } | null> {
    const broadcast = await this.broadcastsService.getById(broadcastId);

    if (!broadcast) {
      await ctx.reply(`Broadcast ID ${broadcastId} not found.`);
      return null;
    }

    const messages = await this.broadcastsService.getMessages(broadcastId);

    if (messages.length === 0) {
      await ctx.reply(`No messages found for broadcast ID ${broadcastId}.`);
      return null;
    }

    return { broadcast, messages };
  }

  protected async getValidUsers(
    audience: BroadcastAudience = DEFAULT_AUDIENCE,
  ): Promise<UserDto[]> {
    const isProd = process.env.NODE_ENV === 'production';
    const users = isProd ? await this.remnaService.getAllUsers() : mockBroadcastUserDto;

    const eligible = users.filter((u) => u.telegramId && !this.isAdmin(u.telegramId));

    const paidUserIds = audienceNeedsPaymentHistory(audience)
      ? new Set(await this.paymentsService.getPaidUserIds())
      : new Set<number>();

    return filterUsersByAudience(eligible, audience, { paidUserIds });
  }

  /**
   * Extract the target audience from a broadcast command, e.g. `/message expired`.
   * Defaults to "all" when no segment is provided.
   */
  protected parseAudience(message: string | undefined): BroadcastAudience {
    const token = message?.split('\n')[0].trim().split(/\s+/)[1];

    return parseAudience(token);
  }

  protected mapErrorMessages(errorMessages?: string[]): string | null {
    return errorMessages && errorMessages.length > 0 ? errorMessages.join('\n') : null;
  }

  protected parseMessageText(
    message: string | undefined,
    entities?: any[],
    commandPrefix?: string,
  ): string | null {
    if (!message || message.startsWith('/start')) return null;

    // Check if message starts with expected command prefix
    if (commandPrefix && !message.startsWith(commandPrefix)) return null;

    const lines = message.split('\n');
    const textLines = lines.slice(1);
    const textToSend = textLines.join('\n');
    if (!textToSend || textToSend.startsWith('/start')) return null;

    // Convert entities to HTML, adjusting offset for removed first line
    if (entities && entities.length > 0) {
      const firstLineLength = lines[0].length + 1; // +1 for newline
      const adjustedEntities = entities
        .map((entity) => ({
          ...entity,
          offset: entity.offset - firstLineLength,
        }))
        .filter((entity) => entity.offset >= 0); // Only keep entities after first line

      return convertEntitiesToHtml(textToSend, adjustedEntities);
    }

    return textToSend;
  }

  /**
   * Like `parseMessageText`, but first splits trailing `[button]` lines off the raw
   * text. They are read before HTML conversion so URLs keep their `&` and `|`.
   */
  protected parseMessageWithButtons(
    message: string | undefined,
    entities: MessageEntity[] | undefined,
    commandPrefix: string,
  ): { ok: true; html: string; buttons: ButtonsDirective } | { ok: false; error: string } | null {
    if (!message) return null;

    const parsed = parseBroadcastButtons(message);
    if (!parsed.ok) return parsed;

    const textEntities = entities?.filter((entity) => entity.offset < parsed.text.length);
    const html = this.parseMessageText(parsed.text, textEntities, commandPrefix);

    return html ? { ok: true, html, buttons: parsed.buttons } : null;
  }

  protected resetState() {
    this.successCount = 0;
    this.failureCount = 0;
    this.errorMessages = [];
  }
}
