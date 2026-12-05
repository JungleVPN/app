import type { ServerResponse } from 'node:http';
import * as process from 'node:process';
import { BotService } from '@bot/bot.service';
import {
  BadGatewayException,
  Controller,
  Get,
  Logger,
  NotFoundException,
  Param,
  Res,
} from '@nestjs/common';

type Sticker = { contentType: string; bytes: Buffer };

const parseAllowlist = (raw: string | undefined): ReadonlySet<string> =>
  new Set(
    (raw ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  );

@Controller('telegram')
export class TelegramController {
  private readonly logger = new Logger(TelegramController.name);
  private readonly allowedFileIds = parseAllowlist(process.env.STICKER_FILE_IDS);
  private readonly cache = new Map<string, Sticker>();

  constructor(private readonly botService: BotService) {}

  /**
   * Proxies a Telegram sticker by file ID so clients avoid a cross-origin
   * redirect to api.telegram.org.
   *
   * The endpoint is public, so only file IDs listed in STICKER_FILE_IDS are
   * served and unknown IDs never reach Telegram (otherwise anyone could burn
   * the bot's API budget and trigger flood waits). Sticker bytes never change
   * for a given file ID, so each one is fetched from Telegram at most once and
   * then answered from memory. Cache-Control is set to 1 day for the same reason.
   */
  @Get('sticker/:fileId')
  async getSticker(@Param('fileId') fileId: string, @Res() res: ServerResponse): Promise<void> {
    if (!this.allowedFileIds.has(fileId)) {
      throw new NotFoundException('Sticker not found');
    }

    const sticker = this.cache.get(fileId) ?? (await this.download(fileId));
    this.cache.set(fileId, sticker);

    res.setHeader('Content-Type', sticker.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(sticker.bytes);
  }

  private async download(fileId: string): Promise<Sticker> {
    const file = await this.botService.bot.api
      .getFile(fileId)
      .catch(() => this.unavailable(fileId));

    if (!file.file_path) {
      throw new NotFoundException(`Sticker file not found for fileId: ${fileId}`);
    }

    const url = `https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${file.file_path}`;
    const upstream = await fetch(url).catch(() => this.unavailable(fileId));

    if (!upstream.ok) {
      return this.unavailable(fileId);
    }

    return {
      contentType: upstream.headers.get('content-type') ?? 'application/octet-stream',
      bytes: Buffer.from(await upstream.arrayBuffer()),
    };
  }

  private unavailable(fileId: string): never {
    this.logger.warn(`Could not fetch sticker ${fileId} from Telegram`);
    throw new BadGatewayException('Sticker is temporarily unavailable');
  }
}
