import { BotContext } from '@bot/bot.types';
import { BroadcastBase } from '@bot/commands/broadcast/broadcast.base';
import { escapeHtml, safeEditMessage, safeEditMessageCaption } from '@bot/utils/utils';
import {
  formatBroadcastButtons,
  resolveButtons,
  toInlineKeyboard,
} from '@broadcasts/broadcast-buttons';
import {
  BroadcastDto,
  BroadcastMessageDto,
  BroadcastsService,
} from '@broadcasts/broadcasts.service';
import { Injectable } from '@nestjs/common';
import { PaymentsService } from '@payments/payments.service';
import { RemnaService } from '@remna/remna.service';
import { BroadcastButton } from '@workspace/types';
import { Bot } from 'grammy';

@Injectable()
export class BroadcastEditCommand extends BroadcastBase {
  constructor(
    readonly remnaService: RemnaService,
    readonly broadcastsService: BroadcastsService,
    readonly paymentsService: PaymentsService,
  ) {
    super(remnaService, broadcastsService, paymentsService);
  }

  register(bot: Bot<BotContext>) {
    bot.command('editmsg', async (ctx) => {
      if (!this.isAdmin(ctx.from?.id)) return;

      const message = ctx.message?.text;
      const entities = ctx.message?.entities;
      if (!message) return;

      await ctx.reply('Starting editing...');

      const parseResult = this.parseBroadcastId(message, 'editmsg');
      if ('error' in parseResult) {
        await ctx.reply(parseResult.error, { parse_mode: 'HTML' });
        return;
      }

      const parsed = this.parseMessageWithButtons(message, entities, '/editmsg');

      if (parsed && !parsed.ok) {
        await ctx.reply(parsed.error);
        return;
      }

      if (!parsed || parsed.html.startsWith('/start')) {
        await ctx.reply('No message text provided.');
        return;
      }

      const textToSend = parsed.html;

      const result = await this.fetchBroadcastWithMessages(ctx, parseResult.broadcastId);
      if (!result) return;

      const { broadcast, messages } = result;

      const buttons = resolveButtons(parsed.buttons, broadcast.buttons);

      await this.editBroadcastMessages(bot, messages, textToSend, buttons);

      const updated = await this.broadcastsService.updateText(
        broadcast.id,
        textToSend,
        parsed.buttons.mode === 'keep' ? undefined : buttons,
      );

      const errorMessagesText = this.mapErrorMessages(this.errorMessages);
      const reply = this.getBroadcastMessage(updated, errorMessagesText);
      await ctx.reply(reply, { parse_mode: 'HTML' });
      this.resetState();
    });
  }

  private async editBroadcastMessages(
    bot: Bot<BotContext>,
    messages: BroadcastMessageDto[],
    textToEdit: string,
    buttons: BroadcastButton[],
  ) {
    // An edit without reply_markup strips the keyboard, so it is always sent.
    const options = { reply_markup: toInlineKeyboard(buttons) ?? { inline_keyboard: [] } };

    await this.processBatch(messages, async (msg) => {
      // Try editing as caption first (for photo messages)
      let result = await safeEditMessageCaption(
        bot,
        msg.telegramId,
        msg.messageId,
        textToEdit,
        options,
      );

      // If caption edit fails (likely text-only message), try editing as text
      if (result !== true && 'error_code' in result) {
        if (result.error_code === 400) {
          result = await safeEditMessage(bot, msg.telegramId, msg.messageId, textToEdit, options);
        }
      }

      if (result !== true && 'error_code' in result) {
        this.errorMessages.push(`${result.description}`);
        throw new Error(result.description);
      }
    });
  }

  private buttonLines(broadcast: BroadcastDto): string {
    const lines = formatBroadcastButtons(broadcast.buttons);
    return lines ? `\n${escapeHtml(lines)}` : '';
  }

  private getBroadcastMessage(broadcast: BroadcastDto, errorMessages?: string | null): string {
    return `Message edited
Broadcast ID: ${broadcast.id}
Success: ${this.successCount}
Failed: ${this.failureCount}

To edit:
<blockquote>
<code>/editmsg ${broadcast.id}
${broadcast.messageText}${this.buttonLines(broadcast)}</code>
</blockquote>

To delete:
<blockquote>
<code>/deletemsg ${broadcast.id}</code>
</blockquote>

<blockquote expandable>
${errorMessages ? `<b>Errors:</b>\n${errorMessages}` : 'No errors.'}
</blockquote>
`;
  }
}
