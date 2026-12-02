import { describe, expect, it, vi } from 'vitest';
import { parseConfig } from '../src/config';
import { passwordResetEmail, verifyEmailEmail } from '../src/lib/emailTemplates';
import { createResendMailer, disabledMailer, MailError } from '../src/lib/mailer';

const message = { to: 'ada@example.test', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' };

describe('Resend mailer', () => {
  it('posts the message to the Resend API with the key and sender', async () => {
    const fetchMock = vi.fn(async () => new Response('{"id":"1"}', { status: 200 }));
    await createResendMailer('re_key', 'Ludomania <noreply@ludomania.in>', fetchMock as unknown as typeof fetch).send(message);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_key');
    expect(JSON.parse(init.body as string)).toEqual({ from: 'Ludomania <noreply@ludomania.in>', to: ['ada@example.test'], subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' });
  });

  it('throws a MailError carrying the status when the provider refuses', async () => {
    const fetchMock = vi.fn(async () => new Response('{"message":"domain not verified"}', { status: 403 }));
    const err = await createResendMailer('k', 'a@b.c', fetchMock as unknown as typeof fetch).send(message).catch((e) => e);
    expect(err).toBeInstanceOf(MailError);
    expect(err.status).toBe(403);
    expect(err.message).not.toContain('domain not verified'); // provider details go to the log, not to callers
  });

  it('is switched off when no provider is configured', async () => {
    expect(disabledMailer.enabled).toBe(false);
    await expect(disabledMailer.send(message)).rejects.toThrow(/not configured/);
  });
});

describe('email templates', () => {
  it('builds a reset email with the link in both versions and the expiry', () => {
    const m = passwordResetEmail('ada@example.test', 'https://ludomania.in/reset-password?token=abc', 30);
    expect(m.to).toBe('ada@example.test');
    expect(m.html).toContain('href="https://ludomania.in/reset-password?token=abc"');
    expect(m.text).toContain('https://ludomania.in/reset-password?token=abc');
    expect(m.text).toContain('30 minutes');
  });

  it('escapes anything that could break out of the HTML', () => {
    const m = verifyEmailEmail('a@b.c', 'https://x.test/?a="><script>alert(1)</script>', 24);
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&#60;script&#62;');
  });
});

describe('mail configuration', () => {
  const base = { MONGODB_URI: 'mongodb://x', JWT_SECRET: 'a-long-enough-secret-value' };
  it('is optional', () => {
    expect(parseConfig(base).RESEND_API_KEY).toBeUndefined();
  });
  it('needs a sender address when a key is set', () => {
    expect(() => parseConfig({ ...base, RESEND_API_KEY: 're_x' })).toThrow(/MAIL_FROM/);
    expect(parseConfig({ ...base, RESEND_API_KEY: 're_x', MAIL_FROM: 'Ludomania <noreply@ludomania.in>' }).MAIL_FROM).toContain('noreply');
  });
});
