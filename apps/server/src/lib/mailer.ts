import { logger } from './logger';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Sends transactional email. `enabled` is false when no provider is configured, so callers can hide or refuse email features. */
export interface Mailer {
  readonly enabled: boolean;
  send(message: MailMessage): Promise<void>;
}

export class MailError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = 'MailError';
  }
}

/** Used when no email provider is configured: email features are switched off rather than pretending to send. */
export const disabledMailer: Mailer = {
  enabled: false,
  async send() {
    throw new MailError('Email is not configured');
  },
};

/** Sends through the Resend HTTP API (https://resend.com/docs/api-reference/emails/send-email). No SDK needed. */
export function createResendMailer(apiKey: string, from: string, fetchImpl: typeof fetch = fetch): Mailer {
  return {
    enabled: true,
    async send({ to, subject, html, text }) {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, html, text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        // The body explains the problem (unverified domain, bad key, ...) and never contains our secrets.
        const detail = (await res.text().catch(() => '')).slice(0, 300);
        logger.error({ status: res.status, detail }, 'email provider rejected a message');
        throw new MailError(`Email provider returned ${res.status}`, res.status);
      }
    },
  };
}
