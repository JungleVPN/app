import * as process from 'node:process';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  apiRoutes,
  GetUserByIdResponseDto,
  Payments,
  WebhookEvent,
  WebhookEventEnum,
} from '@workspace/types';
import axios, { isAxiosError } from 'axios';

/**
 * Listens for payment events and dispatches notifications to external receivers.
 *
 * Currently notifies the bot via HTTP.
 * Extensible: add more @OnEvent handlers or receiver methods (e.g. email)
 * without touching the webhook services that emit events.
 */
/** Events the bot also answers by email, so it needs them for users who never opened it. */
const REACHES_USERS_WITHOUT_TELEGRAM: ReadonlySet<WebhookEvent> = new Set([
  'payment.no_active_method',
]);

@Injectable()
export class BotNotificationService {
  private readonly logger = new Logger(BotNotificationService.name);

  private get botBaseUrl(): string {
    return process.env.BOT_URL || 'http://localhost:7080/bot';
  }

  private get botNotifySecret(): string {
    return process.env.BOT_NOTIFY_SECRET || '';
  }

  private get remnawareBaseUrl(): string {
    return process.env.REMNAWAVE_URL || 'http://localhost:3002/remnawave';
  }

  private async getUserById(userId: number): Promise<GetUserByIdResponseDto> {
    if (userId == null) {
      throw new NotFoundException('User id is required to notify bot');
    }

    try {
      const { data } = await axios.get<GetUserByIdResponseDto | null>(
        `${this.remnawareBaseUrl}${apiRoutes.remnawave.userById(userId)}`,
        {
          headers: {
            'x-service-secret': process.env.INTER_SERVICE_SECRET,
          },
        },
      );
      if (!data) {
        throw new NotFoundException(`User not found: ${userId}`);
      }
      return data;
    } catch (err: unknown) {
      if (err instanceof NotFoundException) {
        throw err;
      }
      if (isAxiosError(err) && err.response?.status === 404) {
        throw new NotFoundException(`User not found: ${userId}`);
      }
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to fetch user by id ${userId}: ${message}`);
      throw err;
    }
  }

  @OnEvent(WebhookEventEnum['payment.succeeded'])
  async onPaymentSucceeded(event: Payments.PaymentSucceededEventPayload): Promise<void> {
    await this.notify('payment.succeeded', event);
  }

  @OnEvent(WebhookEventEnum['payment.autopayment_exhausted'])
  async onAutopaymentExhausted(event: Payments.PaymentFailedEventPayload): Promise<void> {
    await this.notify('payment.autopayment_exhausted', event);
  }

  @OnEvent(WebhookEventEnum['payment.autopayment_failed'])
  async onAutopaymentFailed(event: Payments.PaymentFailedEventPayload): Promise<void> {
    await this.notify('payment.autopayment_failed', event);
  }

  @OnEvent(WebhookEventEnum['payment.canceled'])
  async onCancel(event: Payments.PaymentFailedEventPayload): Promise<void> {
    await this.notify('payment.canceled', event);
  }

  @OnEvent(WebhookEventEnum['payment.no_active_method'])
  async onNoActiveMethods(event: Payments.PaymentFailedEventPayload): Promise<void> {
    await this.notify('payment.no_active_method', event);
  }

  @OnEvent(WebhookEventEnum['payment.insufficient_funds'])
  async onInsufficientFunds(event: Payments.PaymentFailedEventPayload): Promise<void> {
    await this.notify('payment.insufficient_funds', event);
  }

  @OnEvent(WebhookEventEnum['payment.general_decline'])
  async onGeneralDecline(event: Payments.PaymentFailedEventPayload): Promise<void> {
    await this.notify('payment.general_decline', event);
  }

  @OnEvent(WebhookEventEnum['payment.expiry_reminder'])
  async onExpiryReminder(event: Payments.PaymentExpiryReminderEventPayload): Promise<void> {
    try {
      await axios.post(
        `${this.botBaseUrl}${apiRoutes.bot.notifyUserEvent}`,
        event.remnawavePayload,
        {
          headers: { 'x-bot-secret': this.botNotifySecret },
          timeout: 10_000,
        },
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Failed to forward ${event.hoursRemaining}h expiry event to bot for user ${event.userId}: ${message}`,
      );
    }
  }

  /**
   * Sends payment notification to the bot's /notify/payment endpoint.
   * Loads the user from remnawave and includes it in the body. Throws if the user does not exist.
   * HTTP errors from the bot are logged and do not propagate.
   */
  public async notify(
    eventType: WebhookEvent,
    payload: Payments.PaymentSucceededEventPayload | Payments.PaymentFailedEventPayload,
  ): Promise<void> {
    const user = await this.getUserById(payload.userId);

    if (!user.telegramId && !REACHES_USERS_WITHOUT_TELEGRAM.has(eventType)) {
      this.logger.warn(
        `No telegram id found. Skipping bot notification for userId=${payload.userId}`,
      );
      return;
    }

    try {
      await axios.post(
        `${this.botBaseUrl}${apiRoutes.bot.notifyPayment}`,
        {
          eventType,
          payload,
          user,
        },
        {
          headers: {
            'Content-Type': 'application/json',
            'x-bot-secret': this.botNotifySecret,
          },
          timeout: 5_000,
        },
      );

      this.logger.log(
        `Bot notified userId=${payload.userId} telegramId=${user.telegramId ?? 'n/a'}, reason=${eventType ?? 'unknown'}`,
      );
    } catch (err: unknown) {
      const detail = isAxiosError(err)
        ? `${err.message} ${err.response?.data != null ? JSON.stringify(err.response.data) : ''}`
        : err instanceof Error
          ? err.message
          : err;
      this.logger.warn(
        `Failed to notify bot about ${eventType} for userId=${payload.userId}: ${detail}`,
      );
    }
  }
}
