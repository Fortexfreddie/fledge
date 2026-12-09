import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { FastifyAdapter } from '@nestjs/platform-fastify';
import nodemailer, { type Transporter } from 'nodemailer';
import { AppConfig } from '../../platform/config';
import { ApiError } from '../../platform/errors';

@Injectable()
export class RecoveryMailer implements OnModuleDestroy {
  private transport?: Transporter;
  private readonly pending = new Set<Promise<void>>();
  private closing = false;
  constructor(private readonly config: AppConfig, private readonly adapter: HttpAdapterHost<FastifyAdapter>) {}

  async enqueue(email: string, issueToken: () => Promise<string | undefined>) {
    if (!this.config.value.SMTP_URL || !this.config.value.SMTP_FROM || !this.config.value.AUTH_RESET_URL) throw new ApiError(503, 'AUTH_RECOVERY_UNAVAILABLE', 'Account recovery is not configured.');
    if (this.closing || this.pending.size >= 20) throw new ApiError(503, 'AUTH_RECOVERY_UNAVAILABLE', 'Account recovery is temporarily busy. Retry later.');

    // Reserve synchronously, before the lookup or replacement of any existing link.
    const issued = Promise.resolve().then(issueToken);
    const delivery = issued.then(
      (token) => token ? this.deliver(email, token).catch(() => {
        this.adapter.httpAdapter.getInstance().log.warn({ code: 'RECOVERY_DELIVERY_FAILED' }, 'Recovery email delivery failed');
      }) : undefined,
      () => { /* The HTTP caller receives the token issuance error below. */ }
    ).finally(() => { this.pending.delete(delivery); });
    this.pending.add(delivery);
    await issued; // A committed token can be sent asynchronously; never await SMTP in the request.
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
  async onModuleDestroy() {
    this.closing = true;
    await Promise.allSettled(this.pending);
    this.transport?.close();
  }
}
