'use client';

import React, { useCallback, useEffect, useState } from 'react';

type Props = { adminFetch: (url: string, init?: RequestInit) => Promise<Response> };
type Coupon = {
  id: number;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minSpendBdt: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  active: boolean;
};
type Draft = { code: string; type: 'PERCENT' | 'FIXED'; value: string; minSpendBdt: string; maxUses: string; expiresAt: string };

const emptyDraft: Draft = { code: '', type: 'FIXED', value: '100', minSpendBdt: '0', maxUses: '', expiresAt: '' };

export default function AdminCoupons({ adminFetch }: Props) {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/coupons');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load coupons');
      setCoupons(Array.isArray(data.coupons) ? data.coupons : []);
      setError('');
    } catch (e: unknown) {
      if (!(e instanceof Error && e.message === 'Session expired')) setError(e instanceof Error ? e.message : 'Failed to load coupons');
    }
  }, [adminFetch]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const create = async () => {
    setError(''); setBusy(true);
    try {
      const res = await adminFetch('/api/admin/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...draft,
          value: Number(draft.value),
          minSpendBdt: Number(draft.minSpendBdt),
          maxUses: draft.maxUses === '' ? null : Number(draft.maxUses),
          expiresAt: draft.expiresAt ? `${draft.expiresAt}T23:59:59+06:00` : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create coupon');
      setDraft(emptyDraft);
      await load();
    } catch (e: unknown) {
      if (!(e instanceof Error && e.message === 'Session expired')) setError(e instanceof Error ? e.message : 'Failed to create coupon');
    } finally { setBusy(false); }
  };

  const toggle = async (coupon: Coupon) => {
    setError('');
    try {
      const res = await adminFetch(`/api/admin/coupons/${coupon.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !coupon.active }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to update coupon');
      }
      await load();
    } catch (e: unknown) {
      if (!(e instanceof Error && e.message === 'Session expired')) setError(e instanceof Error ? e.message : 'Failed to update coupon');
    }
  };

  const remove = async (coupon: Coupon) => {
    if (!window.confirm(`Delete coupon ${coupon.code}?`)) return;
    setError('');
    try {
      const res = await adminFetch(`/api/admin/coupons/${coupon.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to delete coupon');
      }
      await load();
    } catch (e: unknown) {
      if (!(e instanceof Error && e.message === 'Session expired')) setError(e instanceof Error ? e.message : 'Failed to delete coupon');
    }
  };

  return (
    <section className="mt-6 space-y-4">
      <div>
        <h2 className="font-display text-2xl font-semibold text-primary-dark">Coupons &amp; discounts</h2>
        <p className="text-xs text-muted">Codes are validated server-side for both table bookings and walk-in orders.</p>
      </div>
      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-surface p-5 lg:col-span-5">
          <h3 className="text-sm font-bold text-primary-dark">New coupon</h3>
          <div className="mt-4 space-y-3">
            <label className="block text-xs font-bold text-muted">Code
              <input value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })} placeholder="WELCOME10" className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-bold text-muted">Type
                <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as Draft['type'] })} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm">
                  <option value="FIXED">Fixed BDT</option>
                  <option value="PERCENT">Percent</option>
                </select>
              </label>
              <label className="block text-xs font-bold text-muted">Value
                <input type="number" min={1} value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm" />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-bold text-muted">Min spend (BDT)
                <input type="number" min={0} value={draft.minSpendBdt} onChange={(e) => setDraft({ ...draft, minSpendBdt: e.target.value })} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm" />
              </label>
              <label className="block text-xs font-bold text-muted">Max uses
                <input type="number" min={1} value={draft.maxUses} onChange={(e) => setDraft({ ...draft, maxUses: e.target.value })} placeholder="Unlimited" className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm" />
              </label>
            </div>
            <label className="block text-xs font-bold text-muted">Expiry date (optional)
              <input type="date" value={draft.expiresAt} onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm" />
            </label>
            <button onClick={create} disabled={busy || !draft.code || !draft.value} className="w-full rounded-xl bg-primary-dark py-3 text-sm font-bold text-white disabled:opacity-50">
              {busy ? 'Creating…' : 'Create coupon'}
            </button>
            <p className="text-[11px] text-muted">1 point = BDT 1 off (max 20% of subtotal). Loyalty points are credited when an order is marked served.</p>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 lg:col-span-7">
          <h3 className="text-sm font-bold text-primary-dark">Active &amp; past coupons</h3>
          {coupons.length === 0 && <p className="mt-4 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">No coupons yet.</p>}
          <div className="mt-4 space-y-2">
            {coupons.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3">
                <div>
                  <p className="font-mono text-sm font-bold text-primary-dark">{c.code}</p>
                  <p className="text-[11px] text-muted">
                    {c.type === 'PERCENT' ? `${c.value}% off` : `BDT ${c.value} off`} · min BDT {c.minSpendBdt} · used {c.usedCount}/{c.maxUses ?? '∞'}
                    {c.expiresAt ? ` · expires ${String(c.expiresAt).slice(0, 10)}` : ''}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => toggle(c)} className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold ${c.active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-border text-muted'}`}>
                    {c.active ? 'Active' : 'Disabled'}
                  </button>
                  <button onClick={() => remove(c)} className="rounded-lg border border-rose-200 px-3 py-1.5 text-[11px] font-bold text-rose-700">Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
