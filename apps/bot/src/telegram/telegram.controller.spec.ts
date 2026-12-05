import type { ServerResponse } from 'node:http';
import type { BotService } from '@bot/bot.service';
import { BadGatewayException, NotFoundException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TelegramController } from './telegram.controller';

const ALLOWED_ID = 'CAACAgIAAxkBAAI-allowed';
const OTHER_ALLOWED_ID = 'CAACAgIAAxkBAAI-other';
const BOT_TOKEN = '123456:secret-bot-token';
const STICKER_BYTES = Buffer.from('tgs-bytes');

function stickerResponse(overrides: { status?: number; contentType?: string } = {}) {
  return new Response(STICKER_BYTES, {
    status: overrides.status ?? 200,
    headers: { 'content-type': overrides.contentType ?? 'application/x-tgsticker' },
  });
}

function buildResponse() {
  const headers: Record<string, string> = {};
  const sent: Buffer[] = [];
  const res = {
    setHeader: (name: string, value: string) => {
      headers[name] = value;
    },
    end: (chunk?: Buffer) => {
      if (chunk) sent.push(chunk);
    },
  } as unknown as ServerResponse;
  return { res, headers, body: () => Buffer.concat(sent) };
}

type SetupOptions = {
  allowlist?: string;
  getFile?: (fileId: string) => Promise<{ file_path?: string }>;
  fetchImpl?: () => Promise<Response>;
};

function setup({
  allowlist = ALLOWED_ID,
  getFile = () => Promise.resolve({ file_path: 'stickers/file_1.tgs' }),
  fetchImpl = () => Promise.resolve(stickerResponse()),
}: SetupOptions = {}) {
  vi.stubEnv('STICKER_FILE_IDS', allowlist);
  vi.stubEnv('TELEGRAM_BOT_TOKEN', BOT_TOKEN);
  const getFileSpy = vi.fn(getFile);
  const fetchSpy = vi.fn(fetchImpl);
  vi.stubGlobal('fetch', fetchSpy);
  const botService = { bot: { api: { getFile: getFileSpy } } } as unknown as BotService;
  return { controller: new TelegramController(botService), getFileSpy, fetchSpy };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('TelegramController.getSticker', () => {
  it('serves an allowed sticker with its content type and a one-day cache header', async () => {
    const { controller } = setup();
    const { res, headers, body } = buildResponse();

    await controller.getSticker(ALLOWED_ID, res);

    expect(body()).toEqual(STICKER_BYTES);
    expect(headers).toEqual({
      'Content-Type': 'application/x-tgsticker',
      'Cache-Control': 'public, max-age=86400',
    });
  });

  it('downloads the sticker from the Telegram file endpoint for the resolved path', async () => {
    const { controller, getFileSpy, fetchSpy } = setup();

    await controller.getSticker(ALLOWED_ID, buildResponse().res);

    expect(getFileSpy).toHaveBeenCalledWith(ALLOWED_ID);
    expect(fetchSpy).toHaveBeenCalledWith(
      `https://api.telegram.org/file/bot${BOT_TOKEN}/stickers/file_1.tgs`,
    );
  });

  it('falls back to a binary content type when Telegram sends none', async () => {
    const { controller } = setup({
      fetchImpl: () => Promise.resolve(new Response(STICKER_BYTES)),
    });
    const { res, headers } = buildResponse();

    await controller.getSticker(ALLOWED_ID, res);

    expect(headers['Content-Type']).toBe('application/octet-stream');
  });

  it('answers 404 for a file id that is not on the allowlist without calling Telegram', async () => {
    const { controller, getFileSpy, fetchSpy } = setup();

    await expect(
      controller.getSticker('CAACAgIAAxkBAAI-random', buildResponse().res),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(getFileSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refuses every file id when no allowlist is configured', async () => {
    const { controller, getFileSpy } = setup({ allowlist: '' });

    await expect(controller.getSticker(ALLOWED_ID, buildResponse().res)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    expect(getFileSpy).not.toHaveBeenCalled();
  });

  it('allows every id in a comma separated list and ignores surrounding whitespace and blanks', async () => {
    const { controller } = setup({ allowlist: ` ${ALLOWED_ID} ,, ${OTHER_ALLOWED_ID} ` });

    await expect(controller.getSticker(ALLOWED_ID, buildResponse().res)).resolves.toBeUndefined();
    await expect(
      controller.getSticker(OTHER_ALLOWED_ID, buildResponse().res),
    ).resolves.toBeUndefined();
  });

  it('serves repeat requests from memory without contacting Telegram again', async () => {
    const { controller, getFileSpy, fetchSpy } = setup();
    const second = buildResponse();

    await controller.getSticker(ALLOWED_ID, buildResponse().res);
    await controller.getSticker(ALLOWED_ID, second.res);

    expect(getFileSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(second.body()).toEqual(STICKER_BYTES);
    expect(second.headers['Content-Type']).toBe('application/x-tgsticker');
  });

  it('answers 404 when Telegram returns no file path for an allowed id', async () => {
    const { controller } = setup({ getFile: () => Promise.resolve({}) });

    await expect(controller.getSticker(ALLOWED_ID, buildResponse().res)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('answers 502 when Telegram refuses to resolve the file', async () => {
    const { controller } = setup({
      getFile: () => Promise.reject(new Error('429: retry_after 30')),
    });

    await expect(controller.getSticker(ALLOWED_ID, buildResponse().res)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('answers 502 when the download answers with an error status', async () => {
    const { controller } = setup({
      fetchImpl: () => Promise.resolve(stickerResponse({ status: 404 })),
    });

    await expect(controller.getSticker(ALLOWED_ID, buildResponse().res)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('never leaks the bot token when the download fails', async () => {
    const { controller } = setup({
      fetchImpl: () => Promise.reject(new Error(`connect failed for bot${BOT_TOKEN}`)),
    });

    const failure = await controller
      .getSticker(ALLOWED_ID, buildResponse().res)
      .catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(BadGatewayException);
    expect(JSON.stringify((failure as BadGatewayException).getResponse())).not.toContain(BOT_TOKEN);
  });

  it('retries Telegram on the next request after a failed download instead of caching the failure', async () => {
    const responses = [
      () => Promise.resolve(stickerResponse({ status: 500 })),
      () => Promise.resolve(stickerResponse()),
    ];
    const { controller, fetchSpy } = setup({
      fetchImpl: () => (responses.shift() ?? responses[0])!(),
    });
    const retry = buildResponse();

    await controller.getSticker(ALLOWED_ID, buildResponse().res).catch(() => undefined);
    await controller.getSticker(ALLOWED_ID, retry.res);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(retry.body()).toEqual(STICKER_BYTES);
  });
});
