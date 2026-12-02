'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

type Order = {
  id: number;
  token: string;
  kind: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotalBdt: number;
  discountBdt: number;
  totalBdt: number;
  tableCode: string | null;
  guests: number;
  customerName: string | null;
  createdAt: string;
  couponCode: string | null;
  items: Array<{ name: string; nameBn?: string | null; quantity: number; unitPriceBdt: number }>;
  qrDataUrl: string;
};

export default function OrderTokenPage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token || '');
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    fetch(`/api/orders/${encodeURIComponent(token)}`)
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!ok) throw new Error(d.error || 'Order not found'); setOrder(d.order); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load order'));
  }, [token]);

  if (error) return (
    <main className="min-h-screen bg-[#f6f2ec] p-8 text-center">
      <div className="mx-auto max-w-md rounded-3xl border border-rose-200 bg-white p-7 shadow-sm">
        <h1 className="font-display text-2xl font-semibold text-primary-dark">We couldn’t find that order</h1>
        <p className="mt-2 text-sm text-rose-700">{error}</p>
        <p className="mt-1 text-xs text-muted">Check the token link, or start a new order.</p>
        <div className="mt-5 flex gap-2">
          <Link href="/" className="flex-1 rounded-xl border border-border py-3 text-xs font-bold">Home</Link>
          <Link href="/order" className="flex-1 rounded-xl bg-primary-dark py-3 text-xs font-bold text-white">Order again</Link>
        </div>
      </div>
    </main>
  );
  if (!order) return <main className="min-h-screen bg-[#f6f2ec] p-8 text-center text-muted">Loading your order…</main>;

  const STATUS_LABEL: Record<string, string> = {
    PENDING: 'Received',
    PREPARING: 'Being prepared',
    READY: 'Ready to serve',
    SERVED: 'Served',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
  };
  const paid = order.paymentStatus === 'PAID';
  const statusLabel = STATUS_LABEL[order.status] || order.status;
  const isClosed = ['COMPLETED', 'CANCELLED'].includes(order.status);
  const paymentLabel = paid ? 'Paid' : order.paymentStatus === 'REFUNDED' ? 'Refunded' : order.paymentMethod === 'ONLINE' ? 'Payment pending' : 'Pay at shop';
  return (
    <main className="min-h-screen bg-[#f6f2ec] py-10">
      <div className="mx-auto max-w-lg px-5">
        <div className="rounded-3xl border border-border bg-surface p-7 text-center shadow-sm">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">Brew &amp; Book</p>
          <h1 className="font-display mt-2 text-3xl font-semibold text-primary-dark">{isClosed ? (order.status === 'CANCELLED' ? 'Order cancelled' : 'Order completed') : 'Order placed'}</h1>
          <p className="mt-2 text-sm text-muted">{isClosed ? 'This token is no longer active.' : 'Show this token and QR to your server.'}</p>
          <div className="mx-auto mt-5 w-fit rounded-2xl border border-border bg-background px-5 py-3">
            <p className="text-xs font-bold uppercase tracking-widest text-muted">Token</p>
            <p className="font-mono text-lg font-bold text-primary-dark">{order.token}</p>
          </div>
          {order.qrDataUrl && <img src={order.qrDataUrl} alt="Order QR" className="mx-auto mt-4 h-44 w-44 rounded-xl" />}
          <div className="mt-5 grid grid-cols-2 gap-3 text-left text-sm">
            <div className="rounded-xl bg-background p-3"><p className="text-xs text-muted">Table</p><p className="font-bold">{order.tableCode || '—'}</p></div>
            <div className="rounded-xl bg-background p-3"><p className="text-xs text-muted">Guests</p><p className="font-bold">{order.guests}</p></div>
            <div className="rounded-xl bg-background p-3"><p className="text-xs text-muted">Status</p><p className="font-bold">{statusLabel}</p></div>
            <div className="rounded-xl bg-background p-3"><p className="text-xs text-muted">Payment</p><p className="font-bold">{paymentLabel}</p></div>
          </div>
          <div className="mt-5 rounded-xl border border-border bg-background p-4 text-left">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Items</p>
            {order.items.map((it, i) => (
              <div key={i} className="flex items-center justify-between py-1 text-sm"><span>{it.name} × {it.quantity}</span><span>BDT {it.unitPriceBdt * it.quantity}</span></div>
            ))}
            {order.discountBdt > 0 && <div className="mt-2 flex justify-between text-sm text-emerald-700"><span>Discount{order.couponCode ? ` (${order.couponCode})` : ''}</span><span>- BDT {order.discountBdt}</span></div>}
            <div className="mt-2 flex justify-between border-t border-border pt-2 text-base font-bold"><span>Total</span><span>BDT {order.totalBdt}</span></div>
          </div>
          <div className="mt-6 flex gap-2">
            <Link href="/" className="flex-1 rounded-xl border border-border py-3 text-xs font-bold">Home</Link>
            <Link href={isClosed ? '/order' : '/account'} className="flex-1 rounded-xl bg-primary-dark py-3 text-xs font-bold text-white">{isClosed ? 'Order again' : 'My account'}</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
