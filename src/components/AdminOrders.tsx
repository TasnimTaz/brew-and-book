'use client';

import React, { useCallback, useEffect, useState } from 'react';

type Props = { adminFetch: (url: string, init?: RequestInit) => Promise<Response> };
type Row = {
  id: number; token: string; kind: string; status: string; paymentMethod: string; paymentStatus: string;
  tableCode: string | null; guests: number; customerName: string | null; customerPhone: string | null;
  totalBdt: number; discountBdt: number; couponCode: string | null; createdAt: string;
  loyaltySpent: number; loyaltyEarned: number; customerHiddenAt?: string | null;
};

const BADGE: Record<string, string> = {
  NEW: 'bg-amber-50 text-amber-700 border-amber-200',
  PREPARING: 'bg-sky-50 text-sky-700 border-sky-200',
  READY: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  SERVED: 'bg-slate-100 text-slate-600 border-slate-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UNPAID: 'bg-slate-100 text-slate-600 border-slate-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
};
const badge = (s: string) => <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${BADGE[s] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>{s}</span>;

export default function AdminOrders({ adminFetch }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await adminFetch(`/api/admin/orders${status ? `?status=${status}` : ''}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load orders');
      setRows(Array.isArray(data.orders) ? data.orders : []);
      setError('');
    } catch (e: unknown) {
      if (!(e instanceof Error && e.message === 'Session expired')) setError(e instanceof Error ? e.message : 'Failed to load orders');
    }
  }, [adminFetch, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    const t = setInterval(() => { void load(); }, 20000);
    return () => { window.clearTimeout(timer); clearInterval(t); };
  }, [load]);

  const act = async (row: Row, action: string) => {
    setBusyId(row.id);
    try {
      const res = await adminFetch(`/api/admin/orders/${row.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      await load();
    } catch (e: unknown) { if (!(e instanceof Error && e.message === 'Session expired')) alert(e instanceof Error ? e.message : 'Failed'); }
    finally { setBusyId(null); }
  };

  return (
    <section className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-display text-2xl font-semibold text-primary-dark">Walk-in &amp; pre-orders</h2><p className="text-xs text-muted">Live order queue from bookings and table-side orders.</p></div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold">
          <option value="">All statuses</option>
          {['NEW', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {rows.length === 0 && <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted">No orders found.</div>}
      <div className="grid gap-3 lg:grid-cols-2">
        {rows.map((r) => {
          const busy = busyId === r.id;
          return (
            <div key={r.id} className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="font-mono text-xs font-bold text-primary-dark">{r.token}</p><p className="text-xs text-muted">{r.createdAt} · {r.kind} · {r.tableCode || 'No table'}</p></div>
                <div className="flex gap-1.5">{badge(r.status)}{badge(r.paymentStatus)}</div>
              </div>
              {r.customerHiddenAt && <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-violet-700" title="The customer removed this from their profile; the record is still kept here.">Hidden by customer</p>}
              <p className="mt-2 text-sm">{r.customerName || 'Guest'}{r.customerPhone ? ` · ${r.customerPhone}` : ''} · {r.guests} guest(s)</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-primary-dark">BDT {r.totalBdt}</span>
                {r.discountBdt > 0 && <span className="text-emerald-700">-{r.discountBdt}{r.couponCode ? ` (${r.couponCode})` : ''}</span>}
                {r.loyaltySpent > 0 && <span className="text-violet-700">{r.loyaltySpent} pts used</span>}
                {r.loyaltyEarned > 0 && <span className="text-violet-700">+{r.loyaltyEarned} pts</span>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status === 'NEW' && <button disabled={busy} onClick={() => act(r, 'preparing')} className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Start preparing</button>}
                {r.status === 'PREPARING' && <button disabled={busy} onClick={() => act(r, 'ready')} className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Mark ready</button>}
                {['NEW', 'PREPARING', 'READY'].includes(r.status) && <button disabled={busy} onClick={() => act(r, 'served')} className="rounded-xl border border-border px-3 py-2 text-xs font-bold disabled:opacity-50">Mark served</button>}
                {['NEW', 'PREPARING', 'READY'].includes(r.status) && <button disabled={busy} onClick={() => act(r, 'cancel')} className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">Cancel</button>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
