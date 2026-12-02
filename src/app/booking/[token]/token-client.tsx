'use client';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { isBdPhone } from '@/lib/validate';

type Slot = { id: number; label: string; start: string; end: string };
export default function TokenClient({ token }: { token: string }) {
  type Booking = { token:string; serial:number; status:string; date:string; guests:number; note?:string|null; tableCode:string; slotLabel:string; customerName:string; customerPhone:string; paymentStatus:string; holdExpiresAt?:string|null; totalBdt:number; qrDataUrl?:string; items?: {quantity:number; name:string; unitPriceBdt:number}[] };
  const [data, setData] = useState<Booking | null>(null);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState('');
  const [actionError, setActionError] = useState('');
  const [paying, setPaying] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSlotId, setRescheduleSlotId] = useState<number | ''>('');
  const [rescheduling, setRescheduling] = useState(false);
  const [payNote] = useState(() => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('payment') || ''));

  const load = useCallback(async () => {
    try { const r = await fetch(`/api/bookings/${token}`, { cache: 'no-store' }); const d = await r.json(); if (!r.ok) throw new Error(d.error||'Failed'); setData(d.booking); setError(''); }
    catch(e:unknown){ setError(e instanceof Error ? e.message : 'Failed'); }
  }, [token]);
  useEffect(() => { 
    let active = true;
    (async () => {
      try { const r = await fetch(`/api/bookings/${token}`, { cache: 'no-store' }); const d = await r.json(); if (!r.ok) throw new Error(d.error||'Failed'); if(active){ setData(d.booking); setError(''); } }
      catch(e:unknown){ if(active) setError(e instanceof Error ? e.message : 'Failed'); }
    })();
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    fetch('/api/slots', { cache: 'no-store' }).then(r => r.json()).then(d => setSlots(d.slots || [])).catch(() => {});
  }, []);

  const bookingDate = data?.date ? String(data.date).slice(0,10) : '';
  const effectiveRescheduleDate = rescheduleDate || bookingDate;

  const holding = data?.status === 'HELD';
  useEffect(() => {
    if (!holding) return;
    const t = setInterval(() => { load(); }, 4000);
    return () => clearInterval(t);
  }, [holding, load]);

  const payNow = async () => {
    setActionError('');
    if (!isBdPhone(phone)) { setActionError('Enter the booking phone number to pay.'); return; }
    setPaying(true);
    try {
      const r = await fetch('/api/payments/sslcommerz/init', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, phone }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not start the payment');
      window.location.assign(d.paymentUrl);
    } catch (e: unknown) { setActionError(e instanceof Error ? e.message : 'Could not start the payment'); setPaying(false); }
  };

  const cancel = async () => {
    setMsg(''); setActionError('');
    if (!isBdPhone(phone)) { setActionError('Enter the booking phone number to cancel.'); return; }
    if (!window.confirm('Cancel this booking? This cannot be undone.')) return;
    const r = await fetch(`/api/bookings/${token}/cancel`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ phone }) });
    const d = await r.json(); if (!r.ok) { setActionError(d.error||'Cancel failed'); return; } setMsg('Booking cancelled.'); load();
  };

  const reschedule = async () => {
    setMsg(''); setActionError('');
    if (!phone) { setActionError('Enter your booking phone number first.'); return; }
    if (!effectiveRescheduleDate || !rescheduleSlotId) { setActionError('Choose a new date and time slot.'); return; }
    setRescheduling(true);
    try {
      const r = await fetch(`/api/bookings/${token}/reschedule`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, date: effectiveRescheduleDate, slotId: Number(rescheduleSlotId) }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Reschedule failed');
      setMsg(`Booking moved to ${d.booking.date} at ${d.booking.slotLabel}.`);
      await load();
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Reschedule failed');
    } finally {
      setRescheduling(false);
    }
  };

  if (error) return <div className="min-h-screen bg-[#f6f2ec] p-6"><div className="max-w-xl mx-auto bg-white rounded-2xl p-6 border"><h1 className="font-display text-2xl text-primary-dark">Booking</h1><p className="text-rose-600 mt-2">{error}</p></div></div>;
  if (!data) return <div className="min-h-screen bg-[#f6f2ec] p-6"><div className="max-w-xl mx-auto">Loading...</div></div>;

  const STATUS_LABEL: Record<string, string> = {
    HELD: 'Awaiting payment',
    CONFIRMED: 'Confirmed',
    CANCELLED: 'Cancelled',
    EXPIRED: 'Expired',
    COMPLETED: 'Completed',
    NO_SHOW: 'Missed',
  };
  const PAY_LABEL: Record<string, string> = {
    PAID: 'Paid',
    UNPAID: 'Pay at shop',
    NONE: 'Pay at shop',
    PENDING: 'Payment pending',
    REFUNDED: 'Refunded',
    FAILED: 'Payment failed',
    CANCELLED: 'Payment cancelled',
  };
  const canManage = ['CONFIRMED', 'HELD'].includes(data.status);

  return (
    <div className="min-h-screen bg-[#f6f2ec] p-4 sm:p-6">
      <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-border shadow-sm p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-accent font-semibold">Brew & Book</p>
            <h1 className="font-display text-3xl font-semibold text-primary-dark mt-1">Booking Token</h1>
            <p className="text-sm text-muted mt-1">Show this QR at check-in.</p>
          </div>
          <Link href="/" className="text-sm font-semibold text-primary-dark hover:text-accent">Home</Link>
        </div>

        <div className="mt-6 grid sm:grid-cols-[1fr_auto] gap-6 items-start">
          <div className="space-y-2 text-sm">
            <Row k="Token" v={data.token} />
            <Row k="Serial" v={`#${data.serial}`} />
            <Row k="Table" v={data.tableCode} />
            <Row k="Name" v={data.customerName} />
            <Row k="Phone" v={data.customerPhone} />
            <Row k="Date" v={String(data.date).slice(0,10)} />
            <Row k="Time" v={`${data.slotLabel}`} />
            <Row k="Guests" v={String(data.guests)} />
            <Row k="Status" v={STATUS_LABEL[data.status] || data.status} />
            <Row k="Payment" v={PAY_LABEL[data.paymentStatus] || data.paymentStatus} />
            <Row k="Total" v={`BDT ${data.totalBdt}`} />
          </div>
          <div className="bg-[#faf7f2] border rounded-2xl p-3">
            {data.qrDataUrl ? <img src={data.qrDataUrl} alt="Booking QR" className="w-48 h-48 rounded-lg" /> : null}
            <button onClick={()=>{ if(!data.qrDataUrl) return; const a=document.createElement('a'); a.href=data.qrDataUrl; a.download=`${data.token}.png`; a.click(); }} className="mt-3 w-full rounded-xl bg-primary-dark text-white py-2 text-sm font-semibold cursor-pointer">Download QR</button>
          </div>
        </div>

        {payNote && (
          <div className={`mt-5 rounded-2xl border px-4 py-3 text-sm ${payNote === 'success' && data.status === 'CONFIRMED' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : payNote === 'success' || payNote === 'pending' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
            {payNote === 'success' && data.status === 'CONFIRMED' && 'Payment received. Your booking is confirmed.'}
            {(payNote === 'success' || payNote === 'pending') && data.status !== 'CONFIRMED' && 'We are confirming your payment. This page updates automatically.'}
            {payNote === 'failed' && 'The payment did not go through. Your table is still held for a few minutes, so you can try again below.'}
            {payNote === 'cancelled' && 'You cancelled the payment. Your table is still held for a few minutes, so you can try again below.'}
          </div>
        )}

        {data.status === 'HELD' && data.paymentStatus !== 'PAID' && (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <h2 className="font-semibold text-primary-dark">Payment pending</h2>
            <p className="mt-1 text-xs text-muted">
              Your table is held{data.holdExpiresAt ? ` until ${new Date(data.holdExpiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ' for a few minutes'}. Pay online with bKash, Nagad, Rocket or card to confirm it.
            </p>
            <div className="mt-3">
              <label className="block text-xs font-semibold text-primary-dark">
                Booking phone number
                <input
                  value={phone}
                  onChange={e=>setPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  inputMode="tel"
                  autoComplete="tel"
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm outline-none focus:border-accent"
                />
              </label>
              {phone && !isBdPhone(phone) && <p className="mt-1 text-[11px] font-semibold text-rose-600">Enter a valid number like 01712345678.</p>}
              <button onClick={payNow} disabled={paying || !isBdPhone(phone)} className="mt-2 w-full rounded-xl bg-primary-dark text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">{paying ? 'Opening…' : `Pay BDT ${data.totalBdt}`}</button>
            </div>
          </div>
        )}

        {(data.items?.length ?? 0) > 0 && (
          <div className="mt-6 border-t pt-4">
            <h2 className="font-semibold text-primary-dark mb-2">Pre-order</h2>
            <div className="space-y-1 text-sm">
              {(data.items ?? []).map((it, i:number)=><div key={i} className="flex justify-between"><span>{it.quantity}x {it.name}</span><span>BDT {Number(it.unitPriceBdt)*Number(it.quantity)}</span></div>)}
            </div>
          </div>
        )}

        {canManage ? (
        <div className="mt-6 border-t pt-4">
          <h2 className="font-semibold text-primary-dark mb-2">Manage booking</h2>
          <p className="text-xs text-muted mb-2">Use your booking phone number. Cancellation and rescheduling are allowed up to 2 hours before the current slot.</p>
          <label className="block text-xs font-semibold text-primary-dark">
            Booking phone number
            <input
              value={phone}
              onChange={e=>setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              inputMode="tel"
              autoComplete="tel"
              className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm outline-none focus:border-accent"
            />
          </label>
          {phone && !isBdPhone(phone) && <p className="mt-1 text-[11px] font-semibold text-rose-600">Enter a valid number like 01712345678.</p>}
          <button
            onClick={cancel}
            disabled={!isBdPhone(phone)}
            className="mt-2 w-full rounded-xl border border-rose-200 text-rose-700 px-4 py-2.5 text-sm font-semibold hover:bg-rose-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            Cancel booking
          </button>
          {['CONFIRMED','HELD'].includes(data.status) && (
            <div className="mt-3 rounded-xl border border-border bg-[#faf7f2] p-3">
              <p className="text-sm font-medium text-primary-dark mb-2">Reschedule</p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input type="date" value={effectiveRescheduleDate} onChange={e=>setRescheduleDate(e.target.value)} className="rounded-xl border border-border px-3 py-2.5 text-sm" />
                <select value={rescheduleSlotId} onChange={e=>setRescheduleSlotId(e.target.value ? Number(e.target.value) : '')} className="flex-1 rounded-xl border border-border px-3 py-2.5 text-sm">
                  <option value="">Select time slot</option>
                  {slots.map(s => <option key={s.id} value={s.id}>{s.label} ({s.start}-{s.end})</option>)}
                </select>
                <button onClick={reschedule} disabled={rescheduling || !isBdPhone(phone) || !rescheduleSlotId} className="rounded-xl bg-primary-dark text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">{rescheduling ? 'Moving…' : 'Reschedule'}</button>
              </div>
              {!rescheduleSlotId && <p className="mt-1.5 text-[11px] text-muted">Choose a new time slot to reschedule.</p>}
            </div>
          )}
          {msg && <p role="status" className="text-sm text-emerald-700 mt-2">{msg}</p>}
          {actionError && <p role="alert" className="text-sm text-rose-700 mt-2">{actionError}</p>}
        </div>
        ) : (
          <p className="mt-6 rounded-2xl border border-border bg-[#faf7f2] px-4 py-3 text-center text-xs text-muted">
            This booking is {String(STATUS_LABEL[data.status] || data.status).toLowerCase()} and can no longer be changed online.{' '}
            <Link href="/book" className="font-semibold text-primary-dark underline underline-offset-2">Book a new table</Link>
          </p>
        )}
      </div>
    </div>
  );
}

function Row({k,v}:{k:string;v:string}){ return <div className="flex justify-between gap-4 border-b border-border-light py-1.5"><span className="text-muted">{k}</span><span className="font-medium text-primary-dark text-right">{v}</span></div>; }
