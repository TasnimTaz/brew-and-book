import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

type MailResult = { ok: true } | { ok: false; error: string };

let transporter: Transporter | null = null;

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (transporter) return transporter;
  if (!smtpConfigured()) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

/** True when either the Brevo HTTP API or full SMTP credentials are configured. */
export function emailEnabled() {
  return Boolean(process.env.BREVO_API_KEY) || smtpConfigured();
}

/** Parses `Name <email@host>` or a plain address into Brevo's sender shape. */
function parseSender(): { email: string; name: string } {
  const fallbackName = process.env.EMAIL_SENDER_NAME || 'Brew & Book';
  const raw = (process.env.EMAIL_FROM || process.env.BREVO_SENDER_EMAIL || process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@brewbook.local').trim();
  const match = raw.match(/^(.*)<([^>]+)>$/);
  if (match) {
    const name = match[1].trim().replace(/^"|"$/g, '') || fallbackName;
    return { email: match[2].trim(), name };
  }
  return { email: raw, name: fallbackName };
}

/**
 * Sends mail over Brevo's HTTPS API. This works on hosts that block outbound
 * SMTP ports, such as the Render free plan.
 */
async function sendViaBrevo(to: string, subject: string, html: string, text?: string): Promise<MailResult> {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  if (!apiKey) return { ok: false, error: 'Brevo not configured' };
  const sender = parseSender();
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender,
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text || html.replace(/<[^>]+>/g, ' '),
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      let detail = '';
      try {
        const body = (await res.json()) as { message?: string; code?: string };
        detail = body?.message || body?.code || '';
      } catch {
        // Ignore a non-JSON error body.
      }
      console.error('Brevo send failed', { status: res.status, detail });
      return { ok: false, error: detail || `Brevo failed (${res.status})` };
    }
    return { ok: true };
  } catch (e) {
    console.error('sendViaBrevo failed', e);
    return { ok: false, error: 'Failed to send email' };
  }
}

export async function sendEmail(to: string, subject: string, html: string, text?: string): Promise<MailResult> {
  // Prefer the HTTPS API when configured; it is the only option on hosts that
  // block SMTP ports.
  if (process.env.BREVO_API_KEY) return sendViaBrevo(to, subject, html, text);

  const t = getTransporter();
  if (!t) return { ok: false, error: 'Email not configured' };
  const from = process.env.EMAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@brewbook.local';
  try {
    await t.sendMail({ from, to, subject, html, text: text || html.replace(/<[^>]+>/g, ' ') });
    return { ok: true };
  } catch (e) {
    console.error('sendEmail failed', e);
    return { ok: false, error: 'Failed to send email' };
  }
}
