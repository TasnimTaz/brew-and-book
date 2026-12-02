'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { SiteFooter } from '@/components/Landing';
import { CartItem, MenuCategory, MenuItem, Table } from '@/types';

export default function WalkInOrderPage() {
  const router = useRouter();
  const cartRef = useRef<HTMLDivElement | null>(null);
  const [lang, setLang] = useState<'en' | 'bn'>('en');
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [tableCode, setTableCode] = useState('');
  const [guests, setGuests] = useState(2);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [points, setPoints] = useState(0);
  const [usePoints, setUsePoints] = useState(0);
  const [payMethod, setPayMethod] = useState<'SHOP' | 'ONLINE'>('SHOP');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<number | 'all'>('all');

  const L = (en: string, bn: string) => lang === 'en' ? en : bn;

  useEffect(() => {
    (async () => {
      const [menu, tableRes, me] = await Promise.all([
        fetch('/api/menu').then((r) => r.json()).catch(() => ({})),
        fetch('/api/tables?all=true').then((r) => r.json()).catch(() => ({})),
        fetch('/api/customer/me').then((r) => r.ok ? r.json() : null).catch(() => null),
      ]);
      if (menu.categories) setCategories(menu.categories);
      if (menu.items) setItems(menu.items);
      if (Array.isArray(tableRes.tables)) setTables(tableRes.tables.filter((t: Table) => t.active));
      if (me?.user) setPoints(Number(me.user.loyaltyPoints) || 0);
    })();
  }, []);

  const subtotal = cart.reduce((s, c) => s + c.priceBdt * c.quantity, 0);
  const loyaltyUsed = Math.min(Math.max(0, Math.floor(usePoints)), points, Math.floor(subtotal * 0.2));
  const total = Math.max(0, subtotal - couponDiscount - loyaltyUsed);
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  const shownItems = useMemo(() => items.filter((i) => {
    if (!i.available) return false;
    if (cat !== 'all' && i.categoryId !== cat) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return i.name.toLowerCase().includes(q) || (i.nameBn?.toLowerCase().includes(q) ?? false);
  }), [items, cat, query]);

  const addItem = (item: MenuItem) => {
    const options: Record<string, string> = {};
    if (item.options) Object.entries(item.options).forEach(([k, v]) => { if (Array.isArray(v) && v.length) options[k] = v[0]; });
    const key = `${item.id}-${JSON.stringify(options)}`;
    setCart((prev) => {
      const found = prev.find((c) => c.id === key);
      if (found) return prev.map((c) => c.id === key ? { ...c, quantity: c.quantity + 1 } : c);
      return [...prev, { id: key, menuItemId: item.id, name: item.name, nameBn: item.nameBn, priceBdt: item.priceBdt, quantity: 1, selectedOptions: options }];
    });
  };

  const changeQty = (id: string, delta: number) => setCart((prev) => prev.map((c) => c.id === id ? { ...c, quantity: c.quantity + delta } : c).filter((c) => c.quantity > 0));

  const applyCoupon = async () => {
    setError('');
    try {
      const r = await fetch('/api/coupons/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: couponCode, subtotalBdt: subtotal }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Invalid coupon');
      setCouponDiscount(Number(d.discountBdt) || 0);
    } catch (e) { setCouponDiscount(0); setError(e instanceof Error ? e.message : 'Invalid coupon'); }
  };

  const checkout = async () => {
    setError('');
    if (!tableCode) { setError(L('Select the table you are sitting at', 'আপনি যে টেবিলে বসে আছেন সেটি বেছে নিন')); return; }
    if (!cart.length) { setError(L('Add at least one item', 'অন্তত একটি আইটেম যোগ করুন')); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/walkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableCode, guests, name, phone, email, note, cart, paymentMethod: payMethod, couponCode, loyaltyPoints: usePoints }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to place order');
      if (d.order?.paymentUrl) { window.location.assign(String(d.order.paymentUrl)); return; }
      router.push(`/order/${d.order.token}`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to place order'); }
    finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen bg-[#140d09] text-foreground flex flex-col">
      <Navbar lang={lang} onToggleLang={() => setLang((p) => p === 'en' ? 'bn' : 'en')} cartCount={cartCount} cartTotal={total} onOpenCart={() => cartRef.current?.scrollIntoView({ behavior: 'smooth' })} />
      <main className="flex-1 bg-[#f6f2ec] py-10">
        <div className="mx-auto max-w-[1200px] px-5 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-accent">{L('Already here?', 'এখনই আছেন?')}</p>
              <h1 className="font-display mt-2 text-4xl font-semibold text-primary-dark">{L('Order at your table', 'আপনার টেবিল থেকে অর্ডার')}</h1>
              <p className="mt-2 max-w-2xl text-sm text-muted">{L('No booking needed. Tell us your table and guest count, pick your items, and get a token instantly. Pay at the shop or online.', 'কোনো বুকিং লাগবে না। টেবিল ও অতিথি সংখ্যা বলুন, আইটেম বেছে নিন, সাথে সাথে টোকেন পান। দোকানে বা অনলাইনে পেমেন্ট করুন।')}</p>
            </div>
            <Link href="/account" className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-bold text-primary-dark">{L('My account', 'আমার অ্যাকাউন্ট')}</Link>
          </div>

          {error && <p className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

          <div className="mt-7 grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold text-muted">{L('Your table', 'আপনার টেবিল')}
                    <select value={tableCode} onChange={(e) => { const t = tables.find((x) => x.code === e.target.value); setTableCode(e.target.value); if (t) setGuests(Math.min(guests, t.seats)); }} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm">
                      <option value="">{L('Select table', 'টেবিল বেছে নিন')}</option>
                      {tables.map((t) => <option key={t.id} value={t.code}>{t.code} · {t.seats} seat{t.seats > 1 ? 's' : ''} · {t.zone}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-bold text-muted">{L('Guests', 'অতিথি')}
                    <input type="number" min={1} max={tables.find((t) => t.code === tableCode)?.seats || 20} value={guests} onChange={(e) => setGuests(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm" />
                  </label>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder={L('Name (optional)', 'নাম (ঐচ্ছিক)')} className="rounded-xl border border-border bg-background px-4 py-3 text-sm" />
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={L('Phone (optional)', 'ফোন (ঐচ্ছিক)')} className="rounded-xl border border-border bg-background px-4 py-3 text-sm" />
                  <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder={L('Email (optional)', 'ইমেইল (ঐচ্ছিক)')} className="rounded-xl border border-border bg-background px-4 py-3 text-sm" />
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => setCat('all')} className={`rounded-full px-3 py-1.5 text-xs font-bold ${cat === 'all' ? 'bg-primary-dark text-white' : 'bg-background text-muted'}`}>{L('All', 'সব')}</button>
                  {categories.filter((c) => c.active).map((c) => <button key={c.id} onClick={() => setCat(c.id)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${cat === c.id ? 'bg-primary-dark text-white' : 'bg-background text-muted'}`}>{lang === 'en' ? c.name : (c.nameBn || c.name)}</button>)}
                </div>
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L('Search menu…', 'মেনু খুঁজুন…')} className="mt-4 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm" />
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:max-h-[55vh] lg:overflow-y-auto lg:pr-1 scrollbar-thin">
                  {shownItems.map((item) => (
                    <button key={item.id} onClick={() => addItem(item)} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-4 text-left hover:border-accent cursor-pointer">
                      <div>
                        <p className="text-sm font-bold text-primary-dark">{lang === 'en' ? item.name : (item.nameBn || item.name)}</p>
                        <p className="text-xs text-muted">{item.description?.slice(0, 60) || ''}</p>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-accent">BDT {item.priceBdt}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div ref={cartRef} className="lg:col-span-5 rounded-2xl border border-border bg-surface p-5 lg:sticky lg:top-24 lg:max-h-[80vh] lg:overflow-y-auto scrollbar-thin">
              <h2 className="font-display text-2xl font-semibold text-primary-dark">{L('Your order', 'আপনার অর্ডার')}</h2>
              <div className="mt-4 space-y-2">
                {cart.length === 0 && <p className="text-sm text-muted">{L('No items yet.', 'এখনো কিছু যোগ করা হয়নি।')}</p>}
                {cart.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl bg-background p-3">
                    <div className="min-w-0"><p className="truncate text-sm font-semibold">{c.name}</p><p className="text-xs text-muted">BDT {c.priceBdt} × {c.quantity}</p></div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => changeQty(c.id, -1)} className="h-7 w-7 rounded-lg border border-border text-sm">−</button>
                      <span className="w-5 text-center text-sm">{c.quantity}</span>
                      <button onClick={() => changeQty(c.id, 1)} className="h-7 w-7 rounded-lg border border-border text-sm">+</button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 space-y-3 border-t border-border pt-4">
                <div className="flex gap-2">
                  <input value={couponCode} onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponDiscount(0); }} placeholder={L('Coupon code', 'কুপন কোড')} className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3.5 sm:px-4 py-2.5 text-sm" />
                  <button onClick={applyCoupon} disabled={!couponCode || !subtotal} className="shrink-0 rounded-xl border border-border px-4 text-xs font-bold disabled:opacity-50 cursor-pointer">{L('Apply', 'প্রয়োগ')}</button>
                </div>
                {couponDiscount > 0 && <p className="text-xs font-semibold text-emerald-700">{L('Coupon discount', 'কুপন ছাড়')}: BDT {couponDiscount}</p>}
                {points > 0 && (
                  <label className="block text-xs font-bold text-muted">{L(`Use loyalty points (you have ${points})`, `লয়্যালটি পয়েন্ট ব্যবহার করুন (আপনার আছে ${points})`)}
                    <input type="number" min={0} max={Math.min(points, Math.floor(subtotal * 0.2))} value={usePoints} onChange={(e) => setUsePoints(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm" />
                  </label>
                )}
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('Note (optional)', 'নোট (ঐচ্ছিক)')} className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm" />
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setPayMethod('SHOP')} className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${payMethod === 'SHOP' ? 'border-accent bg-accent/10' : 'border-border'}`}>{L('Pay at shop', 'দোকানে দেব')}</button>
                  <button onClick={() => setPayMethod('ONLINE')} className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${payMethod === 'ONLINE' ? 'border-accent bg-accent/10' : 'border-border'}`}>{L('Pay online', 'অনলাইনে দেব')}</button>
                </div>
                <div className="flex items-center justify-between text-sm"><span className="text-muted">{L('Total', 'মোট')}</span><span className="text-xl font-bold text-primary-dark">BDT {total}</span></div>
                <button onClick={checkout} disabled={busy || !cart.length} className="w-full rounded-xl bg-primary-dark py-3.5 text-sm font-bold text-white disabled:opacity-50">{busy ? L('Placing order…', 'অর্ডার হচ্ছে…') : L('Place order & get token', 'অর্ডার দিন ও টোকেন পান')}</button>
              </div>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter lang={lang} />
    </div>
  );
}
