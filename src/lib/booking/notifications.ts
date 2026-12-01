import { pool } from '@/lib/db';
import { sendSms } from '@/lib/sms';
import { sendEmail, emailEnabled } from '@/lib/email';

function appUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

function fmtDate(d: string | Date) {
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' });
}

type BookingMsgRow = {
  id: number;
  token: string;
  date: string | Date;
  slotLabel: string;
  tableCode: string;
  customerName: string;
  phone: string;
  email: string | null;
};

async function getBookingMsgRow(bookingId: number): Promise<BookingMsgRow | null> {
  const r = await pool.query(
    `SELECT b.id, b.token, b.date, s.label AS "slotLabel", t.code AS "tableCode", u.name AS "customerName", u.phone, u.email
     FROM "Booking" b
     JOIN "TimeSlot" s ON s.id=b."slotId"
     JOIN "Table" t ON t.id=b."tableId"
     JOIN "User" u ON u.id=b."userId"
     WHERE b.id=$1 LIMIT 1`,
    [bookingId]
  );
  return r.rowCount ? (r.rows[0] as BookingMsgRow) : null;
}

export async function sendBookingConfirmation(bookingId: number): Promise<{ sent: boolean; reason?: string }> {
  // Claim send atomically to avoid duplicates from success+IPN/concurrent calls.
  const claim = await pool.query(
    `UPDATE "Booking" SET "confirmationSentAt"=NOW(), "updatedAt"=NOW()
     WHERE id=$1 AND status='CONFIRMED' AND "confirmationSentAt" IS NULL
     RETURNING id`,
    [bookingId]
  );
  if (!claim.rowCount) return { sent: false, reason: 'already-sent-or-not-confirmed' };

  const row = await getBookingMsgRow(bookingId);
  if (!row) return { sent: false, reason: 'not-found' };

  const link = `${appUrl()}/booking/${encodeURIComponent(row.token)}`;
  const msg = `Brew & Book: Your booking is confirmed. Token: ${row.token}, Table ${row.tableCode}, ${fmtDate(row.date)} ${row.slotLabel}. View: ${link}`;
  const smsResult = await sendSms(row.phone, msg);
  let emailOk = false;
  if (row.email && emailEnabled()) {
    const subject = `Brew & Book booking confirmed - ${row.token}`;
    const html = `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#2b2118"><h2>Brew & Book booking confirmed</h2><p>Hi ${row.customerName},</p><p>Your booking is confirmed.</p><ul><li><b>Token:</b> ${row.token}</li><li><b>Table:</b> ${row.tableCode}</li><li><b>Date:</b> ${fmtDate(row.date)}</li><li><b>Slot:</b> ${row.slotLabel}</li></ul><p><a href="${link}">View your booking</a></p></div>`;
    const mail = await sendEmail(row.email, subject, html, msg).catch((e) => {
      console.error('Confirmation email failed', e);
      return { ok: false as const, error: 'Failed to send email' };
    });
    emailOk = mail.ok;
    if (!mail.ok) console.error('Booking confirmation email failed', { bookingId, error: mail.error });
  }

  if (!smsResult.ok && !emailOk) {
    // Allow retry on next confirmation attempt/job when no channel succeeded.
    await pool.query(`UPDATE "Booking" SET "confirmationSentAt"=NULL, "updatedAt"=NOW() WHERE id=$1`, [bookingId]).catch(() => {});
    console.error('Booking confirmation failed on all channels', { bookingId, smsError: smsResult.error });
    return { sent: false, reason: smsResult.error };
  }

  if (!smsResult.ok) console.warn('Booking confirmation SMS failed but email sent', { bookingId, error: smsResult.error });
  return { sent: true };
}

export async function sendBookingReminder(bookingId: number): Promise<{ sent: boolean; reason?: string }> {
  const claim = await pool.query(
    `UPDATE "Booking" SET "reminderSentAt"=NOW(), "updatedAt"=NOW()
     WHERE id=$1 AND status='CONFIRMED' AND "reminderSentAt" IS NULL
     RETURNING id`,
    [bookingId]
  );
  if (!claim.rowCount) return { sent: false, reason: 'already-sent-or-not-confirmed' };

  const row = await getBookingMsgRow(bookingId);
  if (!row) return { sent: false, reason: 'not-found' };

  const link = `${appUrl()}/booking/${encodeURIComponent(row.token)}`;
  const msg = `Brew & Book reminder: Table ${row.tableCode} today ${row.slotLabel}. Token: ${row.token}. Details: ${link}`;
  const smsResult = await sendSms(row.phone, msg);
  let emailOk = false;
  if (row.email && emailEnabled()) {
    const subject = `Brew & Book reminder - ${row.tableCode} ${row.slotLabel}`;
    const html = `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#2b2118"><h2>Brew & Book reminder</h2><p>Hi ${row.customerName},</p><p>Your table is coming up soon.</p><ul><li><b>Token:</b> ${row.token}</li><li><b>Table:</b> ${row.tableCode}</li><li><b>Date:</b> ${fmtDate(row.date)}</li><li><b>Slot:</b> ${row.slotLabel}</li></ul><p><a href="${link}">View your booking</a></p></div>`;
    const mail = await sendEmail(row.email, subject, html, msg).catch((e) => {
      console.error('Reminder email failed', e);
      return { ok: false as const, error: 'Failed to send email' };
    });
    emailOk = mail.ok;
    if (!mail.ok) console.error('Booking reminder email failed', { bookingId, error: mail.error });
  }

  if (!smsResult.ok && !emailOk) {
    await pool.query(`UPDATE "Booking" SET "reminderSentAt"=NULL, "updatedAt"=NOW() WHERE id=$1`, [bookingId]).catch(() => {});
    console.error('Booking reminder failed on all channels', { bookingId, smsError: smsResult.error });
    return { sent: false, reason: smsResult.error };
  }
  if (!smsResult.ok) console.warn('Booking reminder SMS failed but email sent', { bookingId, error: smsResult.error });
  return { sent: true };
}

export async function sendOrderConfirmation(orderId: number): Promise<{ sent: boolean; reason?: string }> {
  const r = await pool.query(
    `SELECT o.id, o.token, o."totalBdt", o."customerName", o."customerPhone", o."customerEmail", t.code AS "tableCode", o.guests
     FROM "Order" o LEFT JOIN "Table" t ON t.id=o."tableId" WHERE o.id=$1 LIMIT 1`,
    [orderId]
  );
  if (!r.rowCount) return { sent: false, reason: 'not-found' };
  const row = r.rows[0] as { id: number; token: string; totalBdt: number; customerName: string | null; customerPhone: string | null; customerEmail: string | null; tableCode: string | null; guests: number };
  const link = `${appUrl()}/order/${encodeURIComponent(row.token)}`;
  const customer = row.customerName || 'Customer';
  const table = row.tableCode ? `Table ${row.tableCode}` : 'your table';
  const msg = `Brew & Book: Your order is placed. Token: ${row.token}, ${table}, ${row.guests} guest(s), Total BDT ${row.totalBdt}. Track: ${link}`;

  let smsOk = false;
  if (row.customerPhone) {
    const sms = await sendSms(row.customerPhone, msg);
    smsOk = !!sms.ok;
    if (!smsOk) console.warn('Order confirmation SMS failed', { orderId, error: sms.ok ? '' : sms.error });
  }
  let emailOk = false;
  if (row.customerEmail && emailEnabled()) {
    const subject = `Brew & Book order placed - ${row.token}`;
    const html = `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#2b2118"><h2>Brew & Book order placed</h2><p>Hi ${customer},</p><ul><li><b>Token:</b> ${row.token}</li><li><b>Table:</b> ${table}</li><li><b>Guests:</b> ${row.guests}</li><li><b>Total:</b> BDT ${row.totalBdt}</li></ul><p><a href="${link}">Track your order</a></p></div>`;
    const mail = await sendEmail(row.customerEmail, subject, html, msg).catch((e) => {
      console.error('Order confirmation email failed', e);
      return { ok: false as const, error: 'Failed to send email' };
    });
    emailOk = !!mail.ok;
  }
  if (!smsOk && !emailOk) return { sent: false, reason: 'no-channel' };
  return { sent: true };
}

export async function sendDueReminders(windowMinutes = 120): Promise<{ checked: number; sent: number; failed: number }> {
  // Bookings starting within next windowMinutes, at least 15 min away, not reminded/cancelled.
  const due = await pool.query(
    `SELECT b.id
     FROM "Booking" b
     JOIN "TimeSlot" s ON s.id=b."slotId"
     WHERE b.status='CONFIRMED'
       AND b."reminderSentAt" IS NULL
       AND (b.date::date + s.start::time) AT TIME ZONE 'Asia/Dhaka' > NOW() + interval '15 minutes'
       AND (b.date::date + s.start::time) AT TIME ZONE 'Asia/Dhaka' <= NOW() + ($1::text || ' minutes')::interval
     ORDER BY b.date, s.start
     LIMIT 100`,
    [String(windowMinutes)]
  );

  let sent = 0;
  let failed = 0;
  for (const row of due.rows) {
    const res = await sendBookingReminder(Number(row.id));
    if (res.sent) sent += 1;
    else if (res.reason !== 'already-sent-or-not-confirmed') failed += 1;
  }
  return { checked: due.rowCount || 0, sent, failed };
}
