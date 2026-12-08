import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { AppConfig } from '../../platform/config';
import { ApiError } from '../../platform/errors';

@Injectable()
export class RecoveryMailer implements OnModuleDestroy {
  private transport?: Transporter;
  private readonly pending = new Set<Promise<void>>();
  private readonly logger = new Logger(RecoveryMailer.name);
  constructor(private readonly config: AppConfig) {}
  assertAvailable() {
    if (!this.config.value.SMTP_URL || !this.config.value.SMTP_FROM || !this.config.value.AUTH_RESET_URL) throw new ApiError(503, 'AUTH_RECOVERY_UNAVAILABLE', 'Account recovery is not configured.');
    if (this.pending.size >= 20) throw new ApiError(503, 'AUTH_RECOVERY_UNAVAILABLE', 'Account recovery is temporarily busy. Retry later.');
  }
  enqueue(email: string, token: string) {
    this.assertAvailable();
    // Delivery is deliberately outside the HTTP response: SMTP timing/failures
    // must not reveal whether an email address has an account. Never log links.
    const delivery = this.deliver(email, token).catch(() => {
      this.logger.warn({ code: 'RECOVERY_DELIVERY_FAILED' });
    }).finally(() => { this.pending.delete(delivery); });
    this.pending.add(delivery);
  }
  private async deliver(email: string, token: string) {
    if (!this.transport) {
      const url = new URL(this.config.value.SMTP_URL!), secure = url.protocol === 'smtps:';
      this.transport = nodemailer.createTransport({
        host: url.hostname, port: Number(url.port || (secure ? 465 : 587)), secure, requireTLS: !secure,
        auth: url.username ? { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) } : undefined,
        pool: true, maxConnections: 2, maxMessages: 100,
        connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
        tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true }, disableFileAccess: true, disableUrlAccess: true
      });
    }
    const url = new URL(this.config.value.AUTH_RESET_URL!);
    url.hash = new URLSearchParams({ token }).toString();
    await this.transport.sendMail({
      from: this.config.value.SMTP_FROM, to: email, subject: 'Reset your Fledge password',
      text: `Use this link to reset your Fledge password:\n\n${url.toString()}\n\nIt expires in ${this.config.value.AUTH_RESET_TTL_SECONDS / 60} minutes and can only be used once. If you did not request this, ignore this email.`
    });
  }
  async onModuleDestroy() { await Promise.allSettled(this.pending); this.transport?.close(); }
}
