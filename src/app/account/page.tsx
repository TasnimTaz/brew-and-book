'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

type User = { id: number; name: string; phone: string; email: string | null; loyaltyPoints: number };
type Booking = { id: number; token: string; status: string; date: string; tableCode: string; slotLabel: string; guests: number; totalBdt: number };
type Order = { id: number; token: string; kind: string; status: string; paymentMethod: string; paymentStatus: string; totalBdt: number; tableCode: string | null; createdAt: string };

export default function AccountPage() {
  const [user, setUser] = useState<User | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [verification, setVerification] = useState<{ phone: string; exp: number; sig: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const me = await fetch('/api/customer/me');
    if (!me.ok) { setUser(null); return; }
    const d = await me.json();
    setUser(d.user);
    const h = await fetch('/api/customer/history').then((r) => r.json()).catch(() => ({}));
    setBookings(Array.isArray(h.bookings) ? h.bookings : []);
    setOrders(Array.isArray(h.orders) ? h.orders : []);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const sendOtp = async () => {
    setError(''); setBusy('send');
    try {
      const r = await fetch('/api/otp/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to send OTP');
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to send OTP'); }
    finally { setBusy(''); }
  };

  const verify = async () => {
    setError(''); setBusy('verify');
    try {
      const r = await fetch('/api/otp/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, code }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Invalid OTP');
      setVerification(d.verification);
    } catch (e) { setError(e instanceof Error ? e.message : 'Invalid OTP'); }
    finally { setBusy(''); }
  };

  const signIn = async () => {
    setError(''); setBusy('signin');
    try {
      const r = await fetch('/api/customer/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ verification, name }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to sign in');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to sign in'); }
    finally { setBusy(''); }
  };

  const logout = async () => {
    await fetch('/api/customer/session', { method: 'DELETE' });
    setUser(null); setBookings([]); setOrders([]); setVerification(null); setCode('');
  };

  if (!user) return (
    <main className="min-h-screen bg-[#f6f2ec] py-12">
      <div className="mx-auto max-w-md rounded-3xl border border-border bg-surface p-7">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">Brew &amp; Book</p>
        <h1 className="font-display mt-2 text-3xl font-semibold text-primary-dark">Sign in</h1>
        <p className="mt-2 text-sm text-muted">Use your phone OTP to see bookings, orders, and loyalty points.</p>
        {error && <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <div className="mt-5 space-y-3">
          <input value={phone} onChange={(e) => { setPhone(e.target.value); setVerification(null); }} placeholder="01XXXXXXXXX" className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm" />
          <button onClick={sendOtp} disabled={busy === 'send' || !phone} className="w-full rounded-xl bg-primary-dark py-3 text-sm font-bold text-white disabled:opacity-50">{busy === 'send' ? 'Sending…' : 'Send OTP'}</button>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit OTP" className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm" />
          <button onClick={verify} disabled={busy === 'verify' || code.length !== 6} className="w-full rounded-xl border border-border py-3 text-sm font-bold disabled:opacity-50">{busy === 'verify' ? 'Verifying…' : 'Verify OTP'}</button>
          {verification && (
            <>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name (optional)" className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm" />
              <button onClick={signIn} disabled={busy === 'signin'} className="w-full rounded-xl bg-accent py-3 text-sm font-bold text-[#1e1610] disabled:opacity-50">Continue</button>
            </>
          )}
        </div>
        <Link href="/" className="mt-5 block text-center text-xs text-muted underline">Back to home</Link>
      </div>
    </main>
  );

  return (
    <main className="min-h-screen bg-[#f6f2ec] py-10">
      <div className="mx-auto max-w-4xl px-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border bg-surface p-6">
          <div><p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">Welcome back</p><h1 className="font-display mt-1 text-3xl font-semibold text-primary-dark">{user.name}</h1><p className="mt-1 text-sm text-muted">{user.phone}{user.email ? ` · ${user.email}` : ''}</p></div>
          <div className="text-right"><p className="text-xs font-bold uppercase tracking-wider text-muted">Loyalty points</p><p className="font-display text-3xl font-bold text-accent">{user.loyaltyPoints}</p><p className="text-[11px] text-muted">1 point = BDT 1 off (max 20%)</p></div>
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={logout} className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-bold">Sign out</button>
          <Link href="/order" className="rounded-xl bg-primary-dark px-4 py-2 text-xs font-bold text-white">Order at table</Link>
          <Link href="/book" className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-bold">Book a table</Link>
        </div>

        <section className="mt-7">
          <h2 className="font-display text-2xl font-semibold text-primary-dark">Upcoming &amp; past bookings</h2>
          <div className="mt-3 space-y-2">
            {bookings.length === 0 && <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted">No bookings yet.</p>}
            {bookings.map((b) => (
              <Link key={b.id} href={`/booking/${b.token}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
                <div><p className="font-mono text-xs font-bold text-primary-dark">{b.token}</p><p className="text-sm">{b.date} · {b.slotLabel} · {b.tableCode} · {b.guests} guest(s)</p></div>
                <span className="text-xs font-bold text-accent">{b.status}</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="font-display text-2xl font-semibold text-primary-dark">Orders</h2>
          <div className="mt-3 space-y-2">
            {orders.length === 0 && <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted">No orders yet.</p>}
            {orders.map((o) => (
              <Link key={o.id} href={`/order/${o.token}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
                <div><p className="font-mono text-xs font-bold text-primary-dark">{o.token}</p><p className="text-sm">{o.createdAt} · {o.tableCode || 'Table'} · {o.kind}</p></div>
                <div className="text-right"><p className="text-sm font-bold">BDT {o.totalBdt}</p><p className="text-xs text-muted">{o.status} · {o.paymentStatus}</p></div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
