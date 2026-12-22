import nodemailer, { type Transporter } from 'nodemailer';
import type { AppLogger } from '../logging/logger.js';
import type { EnvConfig } from '../../config/env.js';

export interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  category: 'verification' | 'password_reset' | 'security_alert' | 'community_invite';
  previewToken?: string;
  deliveryStatus?: 'sent_smtp' | 'captured_dev' | 'queued_retry';
  attempts?: number;
  lastError?: string;
  sentAt: string;
}

export interface EmailSendResult {
  status: 'sent_smtp' | 'captured_dev' | 'queued_retry';
  queuedForRetry: boolean;
}

export class EmailService {
  private readonly transporter: Transporter | null;
  private readonly outbox: OutboundEmail[] = [];
  private readonly retryQueue: OutboundEmail[] = [];

  constructor(
    private readonly config: EnvConfig,
    private readonly logger: AppLogger
  ) {
    if (config.EMAIL_TRANSPORT === 'smtp' && config.SMTP_HOST && config.SMTP_PORT) {
      this.transporter = nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_PORT === 465,
        connectionTimeout: 5000,
        socketTimeout: 10000,
        auth:
          config.SMTP_USER && config.SMTP_PASS
            ? {
                user: config.SMTP_USER,
                pass: config.SMTP_PASS,
              }
            : undefined,
      });
    } else {
      this.transporter = null;
    }
  }

  public async send(
    email: Omit<OutboundEmail, 'sentAt' | 'deliveryStatus' | 'attempts'>
  ): Promise<EmailSendResult> {
    const record: OutboundEmail = {
      ...email,
      attempts: 1,
      sentAt: new Date().toISOString(),
    };

    if (this.transporter) {
      try {
        await this.transporter.sendMail({
          from: this.config.EMAIL_FROM,
          to: email.to,
          subject: email.subject,
          text: email.text,
          html: email.html,
        });
        record.deliveryStatus = 'sent_smtp';
        this.logger.info(
          {
            module: 'email',
            operation: 'send',
            outcome: 'sent_smtp',
            category: email.category,
          },
          `Sent ${email.category} email via SMTP`
        );
        return { status: 'sent_smtp', queuedForRetry: false };
      } catch (err) {
        // PRD §10: graceful degradation on email provider outage without losing pending state
        record.deliveryStatus = 'queued_retry';
        record.lastError = err instanceof Error ? err.message : 'SMTP delivery failed';
        this.retryQueue.unshift(record);
        if (this.retryQueue.length > 200) {
          this.retryQueue.length = 200;
        }
        this.logger.error(
          {
            module: 'email',
            operation: 'send',
            outcome: 'queued_retry',
            category: email.category,
            err: record.lastError,
          },
          `Email provider unavailable; queued ${email.category} email for retry`
        );
        return { status: 'queued_retry', queuedForRetry: true };
      }
    }

    // In local dev/test without SMTP, store in bounded in-memory outbox (never expose in prod logs)
    record.deliveryStatus = 'captured_dev';
    this.outbox.unshift(record);
    if (this.outbox.length > 100) {
      this.outbox.length = 100;
    }

    this.logger.info(
      {
        module: 'email',
        operation: 'send',
        outcome: 'captured_dev',
        category: email.category,
      },
      `Captured ${email.category} email in dev transport`
    );
    return { status: 'captured_dev', queuedForRetry: false };
  }

  public getRetryQueue(): readonly OutboundEmail[] {
    return this.retryQueue;
  }

  public getOutbox(): readonly OutboundEmail[] {
    return this.outbox;
  }

  public clearOutbox(): void {
    this.outbox.length = 0;
    this.retryQueue.length = 0;
  }
}
