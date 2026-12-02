'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';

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
const badge = (s: string) => (
  <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${BADGE[s] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
    {s}
  </span>
);

const STATUSES = ['ALL', 'NEW', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'] as const;

export default function AdminOrders({ adminFetch }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState<string>('ALL');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/orders');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load orders');
      setRows(Array.isArray(data.orders) ? data.orders : []);
      setError('');
    } catch (e: unknown) {
      if (!(e instanceof Error && e.message === 'Session expired')) {
        setError(e instanceof Error ? e.message : 'Failed to load orders');
      }
    }
  }, [adminFetch]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    const t = setInterval(() => { void load(); }, 20000);
    return () => { window.clearTimeout(timer); clearInterval(t); };
  }, [load]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { ALL: rows.length };
    for (const s of STATUSES) {
      if (s !== 'ALL') map[s] = rows.filter((r) => r.status === s).length;
    }
    return map;
  }, [rows]);

  const shown = useMemo(
    () => (status === 'ALL' ? rows : rows.filter((r) => r.status === status)),
    [rows, status]
  );

  const act = async (row: Row, action: string) => {
    setBusyId(row.id);
    try {
      const res = await adminFetch(`/api/admin/orders/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      await load();
    } catch (e: unknown) {
      if (!(e instanceof Error && e.message === 'Session expired')) {
        alert(e instanceof Error ? e.message : 'Failed');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-primary-dark">Live Order Queue</h2>
          <p className="text-xs text-muted">Pre-orders and walk-in table orders · auto-refreshes every 20s</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-bold text-primary-dark hover:border-accent cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {/* Status pipeline pills */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        {STATUSES.map((s) => {
          const active = status === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                active
                  ? 'border-primary-dark bg-primary-dark text-white'
                  : 'border-border bg-surface text-muted hover:border-accent hover:text-primary-dark'
              }`}
            >
              <span>{s === 'ALL' ? 'All' : s[0] + s.slice(1).toLowerCase()}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${active ? 'bg-white/20 text-white' : 'bg-background text-primary-dark'}`}>
                {counts[s] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {shown.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center text-sm text-muted">
          No orders in this queue.
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {shown.map((r) => {
          const busy = busyId === r.id;
          return (
            <div key={r.id} className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 shadow-2xs">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {r.tableCode && (
                        <span className="rounded-lg bg-primary-dark px-2 py-0.5 text-xs font-extrabold text-accent">
                          {r.tableCode}
                        </span>
                      )}
                      <p className="font-mono text-xs font-bold text-primary-dark truncate">{r.token}</p>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">{r.createdAt} · {r.kind}</p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">{badge(r.status)}{badge(r.paymentStatus)}</div>
                </div>

                {r.customerHiddenAt && (
                  <p className="mt-1.5 text-[10px] font-bold uppercase tracking-wide text-violet-700">
                    Hidden by customer
                  </p>
                )}

                <p className="mt-2.5 text-sm font-medium text-foreground">
                  {r.customerName || 'Guest'}
                  {r.customerPhone ? ` · ${r.customerPhone}` : ''} · {r.guests} guest{r.guests > 1 ? 's' : ''}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-extrabold text-primary-dark">BDT {r.totalBdt}</span>
                  {r.discountBdt > 0 && (
                    <span className="text-emerald-700 font-semibold">
                      -{r.discountBdt}{r.couponCode ? ` (${r.couponCode})` : ''}
                    </span>
                  )}
                  {r.loyaltySpent > 0 && <span className="text-violet-700">{r.loyaltySpent} pts used</span>}
                  {r.loyaltyEarned > 0 && <span className="text-violet-700">+{r.loyaltyEarned} pts</span>}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-border/60 pt-3">
                {r.status === 'NEW' && (
                  <button
                    disabled={busy}
                    onClick={() => act(r, 'preparing')}
                    className="rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                  >
                    Start preparing
                  </button>
                )}
                {r.status === 'PREPARING' && (
                  <button
                    disabled={busy}
                    onClick={() => act(r, 'ready')}
                    className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    Mark ready
                  </button>
                )}
                {['NEW', 'PREPARING', 'READY'].includes(r.status) && (
                  <button
                    disabled={busy}
                    onClick={() => act(r, 'served')}
                    className="rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold text-primary-dark hover:border-accent disabled:opacity-50 cursor-pointer"
                  >
                    Mark served
                  </button>
                )}
                {['NEW', 'PREPARING', 'READY'].includes(r.status) && (
                  <button
                    disabled={busy}
                    onClick={() => act(r, 'cancel')}
                    className="ml-auto rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
