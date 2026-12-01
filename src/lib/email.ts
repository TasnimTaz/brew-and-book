import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

type MailResult = { ok: true } | { ok: false; error: string };

let transporter: Transporter | null = null;

function getTransporter() {
  if (transporter) return transporter;
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  return transporter;
}

export function emailEnabled() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function sendEmail(to: string, subject: string, html: string, text?: string): Promise<MailResult> {
  const t = getTransporter();
  if (!t) return { ok: false, error: 'Email not configured' };
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@brewbook.local';
  try {
    await t.sendMail({ from, to, subject, html, text: text || html.replace(/<[^>]+>/g, ' ') });
    return { ok: true };
  } catch (e) {
    console.error('sendEmail failed', e);
    return { ok: false, error: 'Failed to send email' };
  }
}
