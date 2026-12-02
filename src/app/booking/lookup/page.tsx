'use client';
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function LookupPage() {
  const router = useRouter();
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = token.trim();
    if (!t) { setError('Enter your booking token.'); return; }
    setError(''); setLoading(true);
    try {
      const r = await fetch(`/api/bookings/${encodeURIComponent(t)}`);
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setError(d.error || 'We could not find a booking with that token.');
        return;
      }
      router.push(`/booking/${encodeURIComponent(t)}`);
    } catch {
      setError('Something went wrong. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f2ec] p-4 sm:p-6">
      <div className="mx-auto max-w-lg rounded-3xl border border-border bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">Brew &amp; Book</p>
        <h1 className="font-display mt-2 text-3xl font-semibold text-primary-dark">Find your booking</h1>
        <p className="mt-2 text-sm text-muted">Enter the booking token you received to view, reschedule or cancel it.</p>

        <form onSubmit={go} className="mt-6 space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-primary-dark">
              Booking token <span className="text-rose-600" aria-hidden>*</span>
            </span>
            <input
              value={token}
              onChange={(e) => { setToken(e.target.value); if (error) setError(''); }}
              placeholder="BB-20260101-T01-S001-A1B2C3D4"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-required="true"
              aria-invalid={Boolean(error)}
              className="w-full rounded-xl border border-border bg-background px-4 py-3 font-mono text-sm outline-none focus:border-accent"
            />
            <span className="mt-1.5 block text-[11px] text-muted">You received this token after booking. It starts with BB-.</span>
          </label>

          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

          <button
            type="submit"
            disabled={loading || !token.trim()}
            className="w-full btn-primary rounded-xl px-4 py-3 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Looking up…' : 'Find booking'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-muted">
          Looking for your orders? <Link href="/account" className="font-semibold text-primary hover:underline">Open your account</Link>
        </p>
        <Link href="/" className="mt-4 block text-center text-xs text-muted underline underline-offset-4 hover:text-primary-dark">Back to home</Link>
      </div>
    </div>
  );
}
