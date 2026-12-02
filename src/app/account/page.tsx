'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRightIcon,
  CalendarIcon,
  ClockIcon,
  CoffeeIcon,
  LogOutIcon,
  ShoppingBagIcon,
  SparklesIcon,
  TrashIcon,
  UsersIcon,
} from '@/components/Icons';
import { isBdPhone, passwordIssue } from '@/lib/validate';

type User = { id: number; name: string; phone: string; email: string | null; loyaltyPoints: number; createdAt?: string; hasPassword?: boolean };
type Booking = { id: number; token: string; status: string; date: string; tableCode: string; slotLabel: string; guests: number; totalBdt: number };
type Order = { id: number; token: string; kind: string; status: string; paymentMethod: string; paymentStatus: string; totalBdt: number; tableCode: string | null; createdAt: string };
type HistoryKind = 'booking' | 'order';
type SignInMode = 'password' | 'otp' | 'reset';

const BADGE: Record<string, string> = {
  HELD: 'bg-amber-50 text-amber-700 border-amber-200',
  CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  COMPLETED: 'bg-slate-100 text-slate-600 border-slate-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  NO_SHOW: 'bg-rose-50 text-rose-700 border-rose-200',
  NEW: 'bg-amber-50 text-amber-700 border-amber-200',
  PREPARING: 'bg-sky-50 text-sky-700 border-sky-200',
  READY: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  SERVED: 'bg-slate-100 text-slate-600 border-slate-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UNPAID: 'bg-slate-100 text-slate-600 border-slate-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
  NONE: 'bg-slate-100 text-slate-600 border-slate-200',
};

const badgeClass = (status: string) => BADGE[status] || 'bg-slate-100 text-slate-600 border-slate-200';

function formatDate(value: string) {
  if (!value) return '';
  const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function formatMonth(value?: string) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'BB';
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badgeClass(status)}`}>
      {status}
    </span>
  );
}

const inputClass = 'w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent';

export default function AccountPage() {
  const [user, setUser] = useState<User | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [mode, setMode] = useState<SignInMode>('password');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [changeOpen, setChangeOpen] = useState(false);
  const [verification, setVerification] = useState<{ phone: string; exp: number; sig: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resendIn, setResendIn] = useState(0);

  const load = useCallback(async (): Promise<User | null> => {
    try {
      const me = await fetch('/api/customer/me', { cache: 'no-store' });
      if (!me.ok) {
        setUser(null);
        setBookings([]);
        setOrders([]);
        return null;
      }
      const d = await me.json();
      setUser(d.user);
      const hRes = await fetch('/api/customer/history', { cache: 'no-store' });
      const h = hRes.ok ? await hRes.json() : {};
      setBookings(Array.isArray(h.bookings) ? h.bookings : []);
      setOrders(Array.isArray(h.orders) ? h.orders : []);
      return d.user as User;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Cooldown ticker for the OTP resend button.
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setInterval(() => setResendIn((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [resendIn]);

  const newPasswordIssue = newPassword ? passwordIssue(newPassword) : null;
  const passwordsMatch = !confirmPassword || newPassword === confirmPassword;
  const canSavePassword = Boolean(newPassword) && !newPasswordIssue && Boolean(confirmPassword) && passwordsMatch;

  const switchMode = (next: SignInMode) => {
    setMode(next);
    setError('');
    setNotice('');
    setCode('');
    setVerification(null);
    setPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setResendIn(0);
  };

  const loginWithPassword = async () => {
    setError(''); setNotice(''); setBusy('login');
    try {
      const r = await fetch('/api/customer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, password }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Invalid phone or password.');
      setPassword('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to sign in.');
    } finally {
      setBusy('');
    }
  };

  const sendOtp = async () => {
    setError(''); setNotice('');
    if (!isBdPhone(phone)) { setError('Enter a valid mobile number like 01712345678.'); return; }
    setBusy('send');
    try {
      const r = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to send OTP');
      setVerification(null);
      setCode('');
      setResendIn(60);
      setNotice(`A 6-digit code was sent to ${phone}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send OTP');
    } finally {
      setBusy('');
    }
  };

  const verify = async () => {
    setError(''); setNotice(''); setBusy('verify');
    try {
      const r = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Invalid OTP');
      setVerification(d.verification);
      setNotice(mode === 'reset' ? 'Phone verified. Choose a new password.' : 'Phone verified. Add your name and continue.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid OTP');
    } finally {
      setBusy('');
    }
  };

  const signIn = async () => {
    if (!verification) return;
    setError(''); setNotice(''); setBusy('signin');
    try {
      const r = await fetch('/api/customer/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verification, name }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to sign in');
      setVerification(null);
      setCode('');
      setName('');
      const signedIn = await load();
      if (signedIn && !signedIn.hasPassword) {
        setNotice('Signed in. Set a password below so next time you can skip the OTP.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to sign in');
    } finally {
      setBusy('');
    }
  };

  const resetPassword = async () => {
    if (!verification) return;
    const issue = passwordIssue(newPassword);
    if (issue) { setError(issue); return; }
    if (newPassword !== confirmPassword) { setError('Passwords do not match.'); return; }
    setError(''); setNotice(''); setBusy('reset');
    try {
      const r = await fetch('/api/customer/password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verification, password: newPassword }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Failed to reset password');
      setVerification(null);
      setCode('');
      setNewPassword('');
      setConfirmPassword('');
      await load();
      setNotice('Password updated. You are signed in.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reset password');
    } finally {
      setBusy('');
    }
  };

  const savePassword = async () => {
    if (!user) return;
    const issue = passwordIssue(newPassword);
    if (issue) { setError(issue); return; }
    if (newPassword !== confirmPassword) { setError('Passwords do not match.'); return; }
    if (user.hasPassword && !currentPassword) { setError('Enter your current password to change it.'); return; }
    setError(''); setNotice(''); setBusy('save-password');
    try {
      const payload: { password: string; currentPassword?: string } = { password: newPassword };
      if (user.hasPassword) payload.currentPassword = currentPassword;
      const r = await fetch('/api/customer/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Failed to save password');
      setNewPassword('');
      setConfirmPassword('');
      setCurrentPassword('');
      setChangeOpen(false);
      await load();
      setNotice('Password saved. Use it next time you sign in.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save password');
    } finally {
      setBusy('');
    }
  };

  const logout = async () => {
    await fetch('/api/customer/session', { method: 'DELETE' });
    setUser(null);
    setBookings([]);
    setOrders([]);
    setVerification(null);
    setCode('');
    setName('');
    setPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setCurrentPassword('');
    setChangeOpen(false);
    setMode('password');
    setNotice('');
    setError('');
  };

  const removeHistory = async (kind: HistoryKind, token: string) => {
    const label = kind === 'booking' ? 'booking' : 'order';
    if (!window.confirm(`Remove this ${label} from your history?\n\nIt will no longer appear in your profile.`)) return;

    const key = `remove-${kind}-${token}`;
    setBusy(key); setError(''); setNotice('');
    try {
      const res = await fetch(`/api/customer/history?kind=${kind}&token=${encodeURIComponent(token)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to remove history item');

      if (kind === 'booking') setBookings((prev) => prev.filter((x) => x.token !== token));
      else setOrders((prev) => prev.filter((x) => x.token !== token));
      setNotice('Removed from your profile.');
      window.setTimeout(() => setNotice(''), 4500);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove history item');
    } finally {
      setBusy('');
    }
  };

  if (!user) {
    const isPassword = mode === 'password';
    const isReset = mode === 'reset';
    return (
      <main className="min-h-screen bg-[#f6f2ec] px-4 py-10 sm:py-16">
        <div className="mx-auto max-w-5xl">
          <Link href="/" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-primary-dark">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-dark text-accent"><CoffeeIcon className="h-4 w-4" /></span>
            Brew &amp; Book
          </Link>

          <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm">
            <div className="grid md:grid-cols-[1.05fr_1fr]">
              <div className="relative overflow-hidden bg-primary-dark p-8 text-white sm:p-10">
                <div className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-accent/20 blur-3xl" />
                <div className="relative">
                  <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-accent">Your Brew &amp; Book</p>
                  <h1 className="font-display mt-3 text-3xl font-semibold leading-tight">Your table, your orders, your rewards.</h1>
                  <p className="mt-3 max-w-sm text-sm text-white/70">Sign in with your phone number and password. First time here? Verify your phone once, then create your password.</p>
                  <div className="mt-8 space-y-3 text-sm text-white/80">
                    <p className="flex items-center gap-2"><CalendarIcon className="h-4 w-4 text-accent" /> Track every table reservation</p>
                    <p className="flex items-center gap-2"><ShoppingBagIcon className="h-4 w-4 text-accent" /> Follow your food orders live</p>
                    <p className="flex items-center gap-2"><SparklesIcon className="h-4 w-4 text-accent" /> Keep your loyalty points safe</p>
                  </div>
                </div>
              </div>

              <div className="p-6 sm:p-10">
                <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-accent">Customer sign in</p>
                <h2 className="font-display mt-2 text-2xl font-semibold text-primary-dark">
                  {isPassword ? 'Welcome back' : isReset ? 'Reset your password' : 'Sign in with OTP'}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {isPassword
                    ? 'Use your phone number and password.'
                    : isReset
                      ? 'Verify your phone, then choose a new password.'
                      : "We'll text you a one-time code."}
                </p>

                {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
                {notice && <p role="status" aria-live="polite" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}

                {isPassword && (
                  <div className="mt-6 space-y-4">
                    <div>
                      <label className="mb-2 block text-xs font-bold text-primary-dark">Phone number</label>
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        inputMode="tel"
                        autoComplete="tel"
                        aria-invalid={phone.length > 0 && !isBdPhone(phone)}
                        className={inputClass}
                      />
                      {phone.length > 0 && !isBdPhone(phone) && (
                        <p className="mt-1.5 text-[11px] font-semibold text-rose-600">Enter a valid number like 01712345678.</p>
                      )}
                    </div>
                    <div>
                      <label className="mb-2 block text-xs font-bold text-primary-dark">Password</label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Your password"
                        autoComplete="current-password"
                        className={inputClass}
                        onKeyDown={(e) => { if (e.key === 'Enter') void loginWithPassword(); }}
                      />
                    </div>
                    <button
                      onClick={loginWithPassword}
                      disabled={busy === 'login' || !isBdPhone(phone) || !password}
                      className="w-full rounded-xl bg-primary-dark py-3 text-sm font-bold text-white transition hover:bg-primary disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {busy === 'login' ? 'Signing in…' : 'Sign in'}
                    </button>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                      <button onClick={() => switchMode('reset')} className="text-primary hover:underline">Forgot password?</button>
                      <button onClick={() => switchMode('otp')} className="text-muted hover:text-primary-dark">Use OTP instead</button>
                    </div>
                    <p className="text-[11px] text-muted">
                      First time here? <button onClick={() => switchMode('otp')} className="font-semibold text-primary hover:underline">Verify with OTP</button> — you can set a password right after.
                    </p>
                  </div>
                )}

                {!isPassword && (
                  <div className="mt-6 space-y-5">
                    <div>
                      <div className="mb-2 flex items-center gap-2 text-xs font-bold text-primary-dark">
                        <span className="grid h-5 w-5 place-items-center rounded-full bg-primary-dark text-[10px] text-white">1</span>
                        Your phone number
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={phone}
                          onChange={(e) => { setPhone(e.target.value); setVerification(null); }}
                          placeholder="01XXXXXXXXX"
                          inputMode="tel"
                          autoComplete="tel"
                          className="min-w-0 flex-1 rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"
                        />
                        <button
                          onClick={sendOtp}
                          disabled={busy === 'send' || !isBdPhone(phone) || resendIn > 0 || Boolean(verification)}
                          className="shrink-0 rounded-xl bg-primary-dark px-4 py-3 text-xs font-bold text-white transition hover:bg-primary disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {verification ? 'Verified' : busy === 'send' ? 'Sending…' : resendIn > 0 ? `Resend in ${resendIn}s` : 'Send code'}
                        </button>
                      </div>
                      <p className="mt-1.5 text-[11px] text-muted">
                        {phone && !isBdPhone(phone)
                          ? <span className="font-semibold text-rose-600">Enter a valid number like 01712345678.</span>
                          : 'We text a 6-digit code to this number.'}
                      </p>
                    </div>

                    <div>
                      <div className="mb-2 flex items-center gap-2 text-xs font-bold text-primary-dark">
                        <span className="grid h-5 w-5 place-items-center rounded-full bg-primary-dark text-[10px] text-white">2</span>
                        Enter the 6-digit code
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={code}
                          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          className="min-w-0 flex-1 rounded-xl border border-border bg-background px-4 py-3 text-sm tracking-[0.35em] outline-none focus:border-accent"
                        />
                        <button
                          onClick={verify}
                          disabled={busy === 'verify' || code.length !== 6}
                          className="shrink-0 rounded-xl border border-border px-4 py-3 text-xs font-bold text-primary-dark transition hover:bg-surface-alt disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {busy === 'verify' ? 'Checking…' : 'Verify'}
                        </button>
                      </div>
                      <p className="mt-1.5 text-[11px] text-muted">
                        {code.length > 0 && code.length < 6
                          ? <span className="font-semibold text-rose-600">Enter all 6 digits from the SMS.</span>
                          : 'Enter the 6 digits we sent by SMS.'}
                      </p>
                    </div>

                    {verification && isReset && (
                      <div>
                        <div className="mb-2 flex items-center gap-2 text-xs font-bold text-primary-dark">
                          <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-600 text-[10px] text-white">3</span>
                          Choose a new password
                        </div>
                        <div className="space-y-2">
                          <input
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="New password (min 8 characters)"
                            autoComplete="new-password"
                            className={inputClass}
                          />
                          <input
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Confirm new password"
                            autoComplete="new-password"
                            className={inputClass}
                          />
                          {newPasswordIssue && newPassword && <p className="text-[11px] font-semibold text-rose-600">{newPasswordIssue}</p>}
                          {confirmPassword && !passwordsMatch && <p className="text-[11px] font-semibold text-rose-600">Passwords do not match.</p>}
                        </div>
                        <button
                          onClick={resetPassword}
                          disabled={busy === 'reset' || !canSavePassword}
                          className="mt-3 w-full rounded-xl bg-accent py-3 text-sm font-bold text-[#1e1610] transition hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {busy === 'reset' ? 'Saving…' : 'Reset password & sign in'}
                        </button>
                      </div>
                    )}

                    {verification && !isReset && (
                      <div>
                        <div className="mb-2 flex items-center gap-2 text-xs font-bold text-primary-dark">
                          <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-600 text-[10px] text-white">3</span>
                          Almost done
                        </div>
                        <label className="block text-[11px] font-semibold text-muted">
                          Your name <span className="font-normal">(optional)</span>
                        </label>
                        <input
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Rahim Ahmed"
                          autoComplete="name"
                          maxLength={120}
                          className={inputClass}
                        />
                        <p className="mt-1.5 text-[11px] text-muted">Used on your token and profile. You can add it later.</p>
                        <button
                          onClick={signIn}
                          disabled={busy === 'signin'}
                          className="mt-3 w-full rounded-xl bg-accent py-3 text-sm font-bold text-[#1e1610] transition hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {busy === 'signin' ? 'Signing in…' : 'Continue to my profile'}
                        </button>
                      </div>
                    )}

                    <button onClick={() => switchMode('password')} className="text-xs font-semibold text-muted hover:text-primary-dark">
                      ← Back to password sign in
                    </button>
                  </div>
                )}

                <Link href="/" className="mt-6 block text-center text-xs text-muted underline underline-offset-4 hover:text-primary-dark">Back to home</Link>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const memberSince = formatMonth(user.createdAt);
  const activeBookings = bookings.filter((b) => b.status === 'HELD' || b.status === 'CONFIRMED').length;

  return (
    <main className="min-h-screen bg-[#f6f2ec] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-primary-dark">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-dark text-accent"><CoffeeIcon className="h-4 w-4" /></span>
            Brew &amp; Book
          </Link>
          <Link href="/" className="text-xs font-semibold text-muted hover:text-primary-dark">Back to home</Link>
        </header>

        <section className="relative overflow-hidden rounded-3xl bg-primary-dark p-6 text-white shadow-sm sm:p-8">
          <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/20 blur-3xl" />
          <div className="absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-white/5 blur-3xl" />

          <div className="relative flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-accent text-xl font-bold text-primary-dark">
                {initials(user.name)}
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-accent">My profile</p>
                <h1 className="font-display mt-1 text-3xl font-semibold">{user.name}</h1>
                <p className="mt-1 text-sm text-white/70">
                  {user.phone}{user.email ? ` · ${user.email}` : ''}
                </p>
                {memberSince && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-white/60">
                    <CalendarIcon className="h-3.5 w-3.5" /> Member since {memberSince}
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/10 px-5 py-4 text-right">
              <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-white/60">Loyalty points</p>
              <p className="font-display mt-1 text-4xl font-bold text-accent">{user.loyaltyPoints}</p>
              <p className="mt-1 text-[10px] text-white/60">1 point = BDT 1 off (max 20%)</p>
            </div>
          </div>

          <div className="relative mt-6 grid grid-cols-3 gap-3 border-t border-white/10 pt-5">
            <div>
              <p className="text-2xl font-bold">{bookings.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-white/60">Bookings</p>
            </div>
            <div>
              <p className="text-2xl font-bold">{activeBookings}</p>
              <p className="text-[10px] uppercase tracking-wider text-white/60">Active</p>
            </div>
            <div>
              <p className="text-2xl font-bold">{orders.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-white/60">Orders</p>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap gap-2">
          <Link href="/book" className="inline-flex items-center gap-1.5 rounded-xl bg-primary-dark px-4 py-2.5 text-xs font-bold text-white transition hover:bg-primary">
            <CalendarIcon className="h-4 w-4" /> Book a table
          </Link>
          <Link href="/order" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-bold text-primary-dark transition hover:bg-surface-alt">
            <ShoppingBagIcon className="h-4 w-4" /> Order at table
          </Link>
          <button onClick={logout} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-bold text-muted transition hover:border-rose-200 hover:text-rose-700">
            <LogOutIcon className="h-4 w-4" /> Sign out
          </button>
        </div>

        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
        {notice && <p role="status" aria-live="polite" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</p>}

        {!user.hasPassword && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm">
            <h2 className="font-display text-xl font-semibold text-primary-dark">Set a password</h2>
            <p className="mt-1 text-xs text-amber-800">Next time, sign in with your phone number and password — no OTP needed.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 characters)"
                autoComplete="new-password"
                className={inputClass}
              />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                autoComplete="new-password"
                className={inputClass}
              />
            </div>
            {newPasswordIssue && newPassword && <p className="mt-2 text-[11px] font-semibold text-rose-600">{newPasswordIssue}</p>}
            {confirmPassword && !passwordsMatch && <p className="mt-2 text-[11px] font-semibold text-rose-600">Passwords do not match.</p>}
            <button
              onClick={savePassword}
              disabled={busy === 'save-password' || !canSavePassword}
              className="mt-3 rounded-xl bg-primary-dark px-5 py-2.5 text-xs font-bold text-white transition hover:bg-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy === 'save-password' ? 'Saving…' : 'Save password'}
            </button>
          </section>
        )}

        {user.hasPassword && (
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-primary-dark">Password</h2>
                <p className="text-xs text-muted">You can sign in with your phone number and password.</p>
              </div>
              <button
                onClick={() => setChangeOpen((v) => !v)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-primary-dark transition hover:bg-surface-alt"
              >
                {changeOpen ? 'Cancel' : 'Change password'}
              </button>
            </div>
            {changeOpen && (
              <div className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    autoComplete="current-password"
                    className={inputClass}
                  />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 8 characters)"
                    autoComplete="new-password"
                    className={inputClass}
                  />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    autoComplete="new-password"
                    className={inputClass}
                  />
                </div>
                {newPasswordIssue && newPassword && <p className="text-[11px] font-semibold text-rose-600">{newPasswordIssue}</p>}
                {confirmPassword && !passwordsMatch && <p className="text-[11px] font-semibold text-rose-600">Passwords do not match.</p>}
                <button
                  onClick={savePassword}
                  disabled={busy === 'save-password' || !canSavePassword || !currentPassword}
                  className="rounded-xl bg-primary-dark px-5 py-2.5 text-xs font-bold text-white transition hover:bg-primary disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {busy === 'save-password' ? 'Saving…' : 'Update password'}
                </button>
              </div>
            )}
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <section>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold text-primary-dark">Bookings</h2>
                <p className="text-xs text-muted">Upcoming and past table reservations.</p>
              </div>
              <span className="rounded-full bg-surface px-3 py-1 text-[11px] font-bold text-muted">{bookings.length}</span>
            </div>

            <div className="mt-3 space-y-3">
              {bookings.length === 0 && (
                <div className="rounded-2xl border border-dashed border-border bg-surface/60 p-8 text-center">
                  <CalendarIcon className="mx-auto h-7 w-7 text-muted" />
                  <p className="mt-2 text-sm font-semibold text-primary-dark">No bookings yet</p>
                  <p className="mt-1 text-xs text-muted">Your table reservations will appear here.</p>
                  <Link href="/book" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">Book a table <ArrowRightIcon className="h-3.5 w-3.5" /></Link>
                </div>
              )}

              {bookings.map((b) => {
                const isActive = b.status === 'HELD' || b.status === 'CONFIRMED';
                const isRemoving = busy === `remove-booking-${b.token}`;
                return (
                  <article key={b.id} className="rounded-2xl border border-border bg-surface p-4 shadow-sm transition hover:border-accent/40">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={b.status} />
                          {isActive && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Upcoming</span>}
                        </div>
                        <p className="font-display mt-2 text-lg font-semibold text-primary-dark">{formatDate(b.date)}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                          <span className="inline-flex items-center gap-1"><ClockIcon className="h-3.5 w-3.5" />{b.slotLabel}</span>
                          <span className="inline-flex items-center gap-1"><UsersIcon className="h-3.5 w-3.5" />{b.guests} guest(s)</span>
                          <span className="inline-flex items-center gap-1"><CalendarIcon className="h-3.5 w-3.5" />Table {b.tableCode}</span>
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-muted">{b.token}</p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        {b.totalBdt > 0 && <p className="text-sm font-bold text-primary-dark">BDT {b.totalBdt}</p>}
                        <Link href={`/booking/${b.token}`} className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
                          View <ArrowRightIcon className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end border-t border-border/60 pt-3">
                      <button
                        onClick={() => removeHistory('booking', b.token)}
                        disabled={isRemoving}
                        aria-label={`Remove booking ${b.token} from my history`}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />{isRemoving ? 'Removing…' : 'Remove from history'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold text-primary-dark">Orders</h2>
                <p className="text-xs text-muted">Pre-orders and table-side orders.</p>
              </div>
              <span className="rounded-full bg-surface px-3 py-1 text-[11px] font-bold text-muted">{orders.length}</span>
            </div>

            <div className="mt-3 space-y-3">
              {orders.length === 0 && (
                <div className="rounded-2xl border border-dashed border-border bg-surface/60 p-8 text-center">
                  <ShoppingBagIcon className="mx-auto h-7 w-7 text-muted" />
                  <p className="mt-2 text-sm font-semibold text-primary-dark">No orders yet</p>
                  <p className="mt-1 text-xs text-muted">Your food orders will appear here.</p>
                  <Link href="/order" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">Order at a table <ArrowRightIcon className="h-3.5 w-3.5" /></Link>
                </div>
              )}

              {orders.map((o) => {
                const isRemoving = busy === `remove-order-${o.token}`;
                return (
                  <article key={o.id} className="rounded-2xl border border-border bg-surface p-4 shadow-sm transition hover:border-accent/40">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={o.status} />
                          <StatusBadge status={o.paymentStatus} />
                        </div>
                        <p className="font-display mt-2 text-lg font-semibold text-primary-dark">
                          {o.tableCode ? `Table ${o.tableCode}` : 'Table order'}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                          <span className="inline-flex items-center gap-1"><ClockIcon className="h-3.5 w-3.5" />{o.createdAt}</span>
                          <span className="inline-flex items-center gap-1"><ShoppingBagIcon className="h-3.5 w-3.5" />{o.kind === 'BOOKING' ? 'Pre-order' : 'Walk-in'}</span>
                          <span>{o.paymentMethod === 'ONLINE' ? 'Online payment' : 'Pay at shop'}</span>
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-muted">{o.token}</p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <p className="text-sm font-bold text-primary-dark">BDT {o.totalBdt}</p>
                        <Link href={`/order/${o.token}`} className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
                          View <ArrowRightIcon className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end border-t border-border/60 pt-3">
                      <button
                        onClick={() => removeHistory('order', o.token)}
                        disabled={isRemoving}
                        aria-label={`Remove order ${o.token} from my history`}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />{isRemoving ? 'Removing…' : 'Remove from history'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
