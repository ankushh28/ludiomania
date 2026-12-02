import type { MailMessage } from './mailer';

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** One simple, readable layout for every transactional email. Inline styles only: mail clients ignore stylesheets. */
function layout(title: string, intro: string, button: { label: string; url: string }, footer: string): { html: string; text: string } {
  const html = `<!doctype html><html><body style="margin:0;background:#1f0e2a;padding:24px;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px;">
<tr><td>
<p style="margin:0 0 4px;font-size:13px;font-weight:bold;letter-spacing:2px;color:#a21caf;">LUDOMANIA</p>
<h1 style="margin:0 0 12px;font-size:22px;color:#1e1b4b;">${esc(title)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#334155;">${esc(intro)}</p>
<p style="margin:0 0 20px;"><a href="${esc(button.url)}" style="display:inline-block;background:#22c55e;color:#052e16;font-weight:bold;text-decoration:none;padding:12px 22px;border-radius:12px;">${esc(button.label)}</a></p>
<p style="margin:0 0 6px;font-size:12px;color:#64748b;">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all;">${esc(button.url)}</span></p>
<p style="margin:12px 0 0;font-size:12px;color:#64748b;">${esc(footer)}</p>
</td></tr></table></body></html>`;
  const text = `${title}\n\n${intro}\n\n${button.label}: ${button.url}\n\n${footer}\n`;
  return { html, text };
}

export function passwordResetEmail(to: string, url: string, minutes: number): MailMessage {
  const body = layout(
    'Reset your password',
    `Someone asked to reset the password for your Ludomania account. The link works once and expires in ${minutes} minutes.`,
    { label: 'Choose a new password', url },
    'If this was not you, ignore this email: your password stays the same.',
  );
  return { to, subject: 'Reset your Ludomania password', ...body };
}

export function verifyEmailEmail(to: string, url: string, hours: number): MailMessage {
  const body = layout(
    'Confirm your email',
    `Confirm this address so you can get back into your Ludomania account if you ever forget your password. The link expires in ${hours} hours.`,
    { label: 'Confirm email', url },
    'If you did not create a Ludomania account, ignore this email.',
  );
  return { to, subject: 'Confirm your email for Ludomania', ...body };
}
