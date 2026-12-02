'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { SearchIcon } from './Icons';

type Payment = { id: number; status: string; method: string; gateway: string; amountBdt: number; txn: string | null; refundNote?: string | null };
type Row = {
  id: number; token: string; serial: number; status: string; date: string; guests: number; note?: string | null;
  tableCode: string; slotLabel: string; slotStart: string; customerName: string; customerPhone: string;
  orderTotalBdt: number; needsRefund: boolean; payments: Payment[]; customerHiddenAt?: string | null;
};
type Props = { adminFetch: (url: string, init?: RequestInit) => Promise<Response> };
type View = 'day' | 'all' | 'refund';

const todayBd = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
const shiftDay = (d: string, n: number) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400_000).toISOString().slice(0, 10);

const STATUS_STYLE: Record<string, string> = {
  CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  HELD: 'bg-amber-50 text-amber-700 border-amber-200',
  COMPLETED: 'bg-sky-50 text-sky-700 border-sky-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  NO_SHOW: 'bg-slate-100 text-slate-600 border-slate-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
  REFUNDED: 'bg-violet-50 text-violet-700 border-violet-200',
  UNPAID: 'bg-slate-100 text-slate-600 border-slate-200',
};
const Badge = ({ text }: { text: string }) => (
  <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${STATUS_STYLE[text] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
    {text.replace('_', ' ')}
  </span>
);

const BOOKING_STATUSES = ['ALL', 'CONFIRMED', 'HELD', 'COMPLETED', 'NO_SHOW', 'CANCELLED'] as const;

export default function AdminBookings({ adminFetch }: Props) {
  const [view, setView] = useState<View>('day');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [date, setDate] = useState(todayBd());
  const [rows, setRows] = useState<Row[]>([]);
  const [refundCount, setRefundCount] = useState(0);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const url = view === 'refund' ? '/api/admin/bookings?filter=refund' : view === 'all' ? '/api/admin/bookings?filter=all' : `/api/admin/bookings?date=${date}`;
        const res = await adminFetch(url);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load');
        if (!active) return;
        setRows(Array.isArray(data.bookings) ? data.bookings : []);
        setError('');
      } catch (e: unknown) {
        if (!active || (e instanceof Error && e.message === 'Session expired')) return;
        setError(e instanceof Error ? e.message : 'Failed to load bookings');
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    const t = setInterval(() => { void run(); }, 20000);
    return () => { active = false; clearInterval(t); };
  }, [adminFetch, view, date, reloadKey]);

  useEffect(() => {
    let active = true;
    adminFetch('/api/admin/bookings?filter=refund').then((r) => r.json()).then((d) => { if (active && d.bookings) setRefundCount(d.bookings.length); }).catch(() => {});
    return () => { active = false; };
  }, [adminFetch, rows]);

  const act = async (row: Row, action: 'complete' | 'no_show' | 'cancel') => {
    const label = { complete: 'check in', no_show: 'mark as no-show', cancel: 'cancel' }[action];
    if (!confirm(`${label[0].toUpperCase() + label.slice(1)} booking ${row.token} (${row.customerName})?`)) return;
    setBusyId(row.id);
    try {
      const res = await adminFetch(`/api/admin/bookings/${row.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      reload();
    } catch (e: unknown) { if (!(e instanceof Error && e.message === 'Session expired')) alert(e instanceof Error ? e.message : 'Failed'); }
    finally { setBusyId(null); }
  };

  const refund = async (row: Row, p: Payment) => {
    const note = prompt(`Refund BDT ${p.amountBdt} to ${row.customerName} (${row.customerPhone}).\nFirst refund it in your SSLCommerz merchant panel, then write a note (e.g. reference no.) and press OK:`);
    if (note === null) return;
    setBusyId(row.id);
    try {
      const res = await adminFetch(`/api/admin/payments/${p.id}/refund`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      reload();
    } catch (e: unknown) { if (!(e instanceof Error && e.message === 'Session expired')) alert(e instanceof Error ? e.message : 'Failed'); }
    finally { setBusyId(null); }
  };

  const remove = async (row: Row) => {
    if (!confirm(`Delete booking ${row.token} (${row.customerName}) permanently? This cannot be undone.`)) return;
    setBusyId(row.id);
    try {
      const res = await adminFetch(`/api/admin/bookings/${row.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete booking');
      reload();
    } catch (e: unknown) { if (!(e instanceof Error && e.message === 'Session expired')) alert(e instanceof Error ? e.message : 'Failed to delete booking'); }
    finally { setBusyId(null); }
  };

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = { ALL: rows.length };
    for (const s of BOOKING_STATUSES) {
      if (s !== 'ALL') map[s] = rows.filter((r) => r.status === s).length;
    }
    return map;
  }, [rows]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return [r.token, r.customerName, r.customerPhone, r.tableCode].some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, query, statusFilter]);

  const stats = useMemo(() => {
    const live = rows.filter((r) => r.status === 'CONFIRMED' || r.status === 'COMPLETED');
    const onlinePaid = rows.flatMap((r) => r.payments).filter((p) => p.status === 'PAID' && p.method === 'ONLINE').reduce((s, p) => s + p.amountBdt, 0);
    return { total: rows.length, expected: live.filter((r) => r.status === 'CONFIRMED').length, checkedIn: live.filter((r) => r.status === 'COMPLETED').length, guests: live.reduce((s, r) => s + r.guests, 0), onlinePaid };
  }, [rows]);

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Token', 'Date', 'Slot', 'Table', 'Guests', 'Customer', 'Phone', 'Status', 'OrderBDT', 'PaidBDT'];
    const lines = shown.map((r) => {
      const paid = r.payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amountBdt, 0);
      return [r.token, r.date.slice(0, 10), r.slotLabel, r.tableCode, r.guests, r.customerName, r.customerPhone, r.status, r.orderTotalBdt, paid].map(esc).join(',');
    });
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `brew-book-${view === 'day' ? date : view}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pill = (active: boolean) => `rounded-full border px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${active ? 'border-primary-dark bg-primary-dark text-white' : 'border-border bg-surface text-muted hover:border-accent'}`;

  return (
    <div className="space-y-5">
      {/* Top Toolbar: View Mode + Date Navigation + Search + Export */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => { setLoading(true); setView('day'); }} className={pill(view === 'day')}>By date</button>
          <button onClick={() => { setLoading(true); setView('all'); }} className={pill(view === 'all')}>All bookings</button>
          <button onClick={() => { setLoading(true); setView('refund'); }} className={pill(view === 'refund')}>
            Needs refund {refundCount > 0 && <span className="ml-1 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">{refundCount}</span>}
          </button>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={reload}
              className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-primary-dark hover:border-accent cursor-pointer"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={shown.length === 0}
              className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-primary-dark hover:border-accent disabled:opacity-40 cursor-pointer"
            >
              Export CSV
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          {view === 'day' && (
            <div className="flex items-center gap-1.5">
              <button onClick={() => { setLoading(true); setDate(shiftDay(date, -1)); }} className="rounded-xl border border-border px-3 py-2 text-sm cursor-pointer hover:border-accent" aria-label="Previous day">‹</button>
              <input type="date" value={date} onChange={(e) => { if (e.target.value) { setLoading(true); setDate(e.target.value); } }} className="min-w-0 flex-1 sm:flex-none rounded-xl border border-border bg-background px-3 py-2 text-xs sm:text-sm" />
              <button onClick={() => { setLoading(true); setDate(shiftDay(date, 1)); }} className="rounded-xl border border-border px-3 py-2 text-sm cursor-pointer hover:border-accent" aria-label="Next day">›</button>
              <button onClick={() => { setLoading(true); setDate(todayBd()); }} className="rounded-xl border border-border px-3 py-2 text-xs font-bold cursor-pointer hover:border-accent">Today</button>
            </div>
          )}
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Quick check-in: search token, phone, name, or table..."
              className="w-full rounded-xl border border-border bg-background py-2 pl-10 pr-4 text-sm focus:border-accent focus:outline-hidden"
            />
          </div>
        </div>
      </div>

      {/* Live Stats Strip */}
      {(view === 'day' || view === 'all') && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Bookings', stats.total, `${stats.guests} guests`],
            ['Expected', stats.expected, 'Ready to check in'],
            ['Checked in', stats.checkedIn, 'Completed visits'],
            ['Online paid', `BDT ${stats.onlinePaid}`, 'Verified payments'],
          ].map(([k, v, sub]) => (
            <div key={String(k)} className="rounded-2xl border border-border bg-surface p-4 shadow-2xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{k}</p>
              <p className="font-display mt-1 text-2xl font-semibold text-primary-dark">{v}</p>
              <p className="mt-0.5 text-[11px] text-muted">{sub}</p>
            </div>
          ))}
        </div>
      )}

      {/* Status Filter Pills */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        {BOOKING_STATUSES.map((s) => {
          const active = statusFilter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                active
                  ? 'border-primary-dark bg-primary-dark text-white'
                  : 'border-border bg-surface text-muted hover:border-accent hover:text-primary-dark'
              }`}
            >
              <span>{s === 'ALL' ? 'All' : s.replace('_', ' ')}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${active ? 'bg-white/20 text-white' : 'bg-background text-primary-dark'}`}>
                {statusCounts[s] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      {!loading && !error && shown.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center text-sm text-muted">
          {view === 'refund' ? 'No refunds waiting. All clear.' : view === 'all' ? 'No bookings found.' : 'No bookings match this filter.'}
        </div>
      )}

      <div className="space-y-3">
        {shown.map((r) => {
          const online = r.payments.find((p) => p.method === 'ONLINE' && (p.status === 'PAID' || p.status === 'REFUNDED')) || r.payments[r.payments.length - 1];
          const busy = busyId === r.id;
          return (
            <div key={r.id} className={`rounded-2xl border bg-surface p-4 shadow-2xs ${r.needsRefund ? 'border-rose-300 ring-1 ring-rose-200' : 'border-border'}`}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="shrink-0 rounded-xl bg-primary-dark px-3 py-2 text-center text-white min-w-[68px]">
                    <p className="text-sm font-extrabold">{r.tableCode}</p>
                    <p className="text-[10px] opacity-80">{r.slotStart || r.slotLabel}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-primary-dark truncate">
                      {r.customerName} <span className="font-normal text-muted">· {r.guests} guests</span>
                    </p>
                    <p className="text-xs text-muted break-all mt-0.5">
                      {r.customerPhone} · <span className="font-mono">{r.token}</span>
                      {view !== 'day' ? ` · ${r.date.slice(0, 10)}` : ''}
                    </p>
                    {r.note && <p className="mt-1 text-xs italic text-muted">“{r.note}”</p>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Badge text={r.status} />
                  {online ? <Badge text={online.status} /> : <Badge text="UNPAID" />}
                  {r.customerHiddenAt && (
                    <span title="The customer removed this from their profile; the record is still kept here." className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700">
                      Hidden by customer
                    </span>
                  )}
                  {(online || r.orderTotalBdt > 0) && (
                    <span className="text-xs font-extrabold text-primary-dark">BDT {online ? online.amountBdt : r.orderTotalBdt}</span>
                  )}
                </div>
              </div>

              {r.payments.some((p) => p.refundNote) && (
                <p className="mt-2 text-xs text-violet-700">Refund note: {r.payments.find((p) => p.refundNote)?.refundNote}</p>
              )}

              <div className="mt-3 flex flex-wrap gap-2 border-t border-border/60 pt-3">
                {r.status === 'CONFIRMED' && (
                  <button disabled={busy} onClick={() => act(r, 'complete')} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
                    Check in
                  </button>
                )}
                {r.status === 'CONFIRMED' && (
                  <button disabled={busy} onClick={() => act(r, 'no_show')} className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-muted hover:border-accent disabled:opacity-50 cursor-pointer">
                    No-show
                  </button>
                )}
                {(r.status === 'CONFIRMED' || r.status === 'HELD') && (
                  <button disabled={busy} onClick={() => act(r, 'cancel')} className="rounded-xl border border-rose-200 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer">
                    Cancel
                  </button>
                )}
                {r.needsRefund && r.payments.filter((p) => p.status === 'PAID' && p.method === 'ONLINE').map((p) => (
                  <button key={p.id} disabled={busy} onClick={() => refund(r, p)} className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer">
                    Mark refunded - BDT {p.amountBdt}
                  </button>
                ))}
                <button disabled={busy} onClick={() => remove(r)} className="ml-auto rounded-xl border border-rose-300 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer">
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
