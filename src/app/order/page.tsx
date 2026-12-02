'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { SiteFooter } from '@/components/Landing';
import { CartItem, MenuCategory, MenuItem, Table } from '@/types';
import { isBdPhone, isEmail } from '@/lib/validate';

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
  const [onlineOk, setOnlineOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<number | 'all'>('all');

  const L = (en: string, bn: string) => lang === 'en' ? en : bn;

  useEffect(() => {
    (async () => {
      const [menu, tableRes, me, pay] = await Promise.all([
        fetch('/api/menu').then((r) => r.json()).catch(() => ({})),
        fetch('/api/tables?all=true').then((r) => r.json()).catch(() => ({})),
        fetch('/api/customer/me').then((r) => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/payments/config').then((r) => r.json()).catch(() => ({})),
      ]);
      if (menu.categories) setCategories(menu.categories);
      if (menu.items) setItems(menu.items);
      if (Array.isArray(tableRes.tables)) setTables(tableRes.tables.filter((t: Table) => t.active));
      if (me?.user) setPoints(Number(me.user.loyaltyPoints) || 0);
      if (pay && typeof pay.online === 'boolean') setOnlineOk(pay.online);
    })();
  }, []);

  const subtotal = cart.reduce((s, c) => s + c.priceBdt * c.quantity, 0);
  const loyaltyUsed = Math.min(Math.max(0, Math.floor(usePoints)), points, Math.floor(subtotal * 0.2));
  const total = Math.max(0, subtotal - couponDiscount - loyaltyUsed);
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const maxGuests = tables.find((t) => t.code === tableCode)?.seats || 20;
  const method = onlineOk ? payMethod : 'SHOP';
  const phoneInvalid = phone.trim().length > 0 && !isBdPhone(phone);
  const emailInvalid = email.trim().length > 0 && !isEmail(email);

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
    if (!tableCode) { setError(L('Select the table you are sitting at.', 'আপনি যে টেবিলে বসে আছেন সেটি বেছে নিন।')); return; }
    if (!cart.length) { setError(L('Add at least one item.', 'অন্তত একটি আইটেম যোগ করুন।')); return; }
    if (phoneInvalid) { setError(L('Enter a valid mobile number like 01712345678, or leave it blank.', '01712345678 এর মতো সঠিক নম্বর দিন, অথবা খালি রাখুন।')); return; }
    if (emailInvalid) { setError(L('Enter a valid email address, or leave it blank.', 'সঠিক ইমেইল দিন, অথবা খালি রাখুন।')); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/walkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableCode, guests, name: name.trim(), phone, email: email.trim(), note, cart, paymentMethod: method, couponCode, loyaltyPoints: usePoints }),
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

          {error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

          <div className="mt-7 grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-bold text-muted">
                    {L('Your table', 'আপনার টেবিল')} <span className="text-rose-600" aria-hidden>*</span>
                    <select
                      value={tableCode}
                      onChange={(e) => { const t = tables.find((x) => x.code === e.target.value); setTableCode(e.target.value); if (t) setGuests((g) => Math.min(g, t.seats)); }}
                      aria-required="true"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"
                    >
                      <option value="">{L('Select your table', 'আপনার টেবিল বেছে নিন')}</option>
                      {tables.map((t) => <option key={t.id} value={t.code}>{t.code} · {t.seats} {L(t.seats > 1 ? 'seats' : 'seat', 'সিট')} · {t.zone}</option>)}
                    </select>
                  </label>
                  <label className="block text-xs font-bold text-muted">
                    {L('Guests', 'অতিথি')} <span className="text-rose-600" aria-hidden>*</span>
                    <span className="ml-1 font-normal">{L(`(max ${maxGuests})`, `(সর্বোচ্চ ${maxGuests})`)}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={maxGuests}
                      value={guests}
                      onChange={(e) => setGuests(Math.min(maxGuests, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
                      aria-required="true"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"
                    />
                  </label>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <label className="block text-xs font-bold text-muted">
                    {L('Name', 'নাম')} <span className="font-normal">{L('(optional)', '(ঐচ্ছিক)')}</span>
                    <input value={name} onChange={(e) => setName(e.target.value)} placeholder={L('Your name', 'আপনার নাম')} autoComplete="name" maxLength={120} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent" />
                  </label>
                  <label className="block text-xs font-bold text-muted">
                    {L('Phone', 'ফোন')} <span className="font-normal">{L('(optional)', '(ঐচ্ছিক)')}</span>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01712345678"
                      inputMode="tel"
                      autoComplete="tel"
                      aria-invalid={phoneInvalid}
                      className={`mt-1 w-full rounded-xl border bg-background px-4 py-3 text-sm outline-none focus:border-accent ${phoneInvalid ? 'border-rose-300' : 'border-border'}`}
                    />
                  </label>
                  <label className="block text-xs font-bold text-muted">
                    {L('Email', 'ইমেইল')} <span className="font-normal">{L('(optional)', '(ঐচ্ছিক)')}</span>
                    <input
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      aria-invalid={emailInvalid}
                      className={`mt-1 w-full rounded-xl border bg-background px-4 py-3 text-sm outline-none focus:border-accent ${emailInvalid ? 'border-rose-300' : 'border-border'}`}
                    />
                  </label>
                </div>
                {(phoneInvalid || emailInvalid) && (
                  <p className="mt-2 text-[11px] font-semibold text-rose-600">
                    {phoneInvalid ? L('Check the phone number format (01XXXXXXXXX).', 'ফোন নম্বরের ফরম্যাট দেখুন (01XXXXXXXXX)।') : L('Check the email address.', 'ইমেইল ঠিকানাটি দেখুন।')}
                  </p>
                )}
                <p className="mt-2 text-[11px] text-muted">{L('Name, phone and email are optional — we show your token on the next screen.', 'নাম, ফোন ও ইমেইল ঐচ্ছিক — টোকেন পরের স্ক্রিনে দেখানো হবে।')}</p>
              </div>

              <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setCat('all')} className={`rounded-full px-3.5 py-2 text-xs font-bold ${cat === 'all' ? 'bg-primary-dark text-white' : 'bg-background text-muted'}`}>{L('All', 'সব')}</button>
                  {categories.filter((c) => c.active).map((c) => <button type="button" key={c.id} onClick={() => setCat(c.id)} className={`rounded-full px-3.5 py-2 text-xs font-bold ${cat === c.id ? 'bg-primary-dark text-white' : 'bg-background text-muted'}`}>{lang === 'en' ? c.name : (c.nameBn || c.name)}</button>)}
                </div>
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L('Search menu…', 'মেনু খুঁজুন…')} className="mt-4 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent" />
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:max-h-[55vh] lg:overflow-y-auto lg:pr-1 scrollbar-thin">
                  {shownItems.map((item) => (
                    <button type="button" key={item.id} onClick={() => addItem(item)} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-4 text-left hover:border-accent cursor-pointer">
                      <div>
                        <p className="text-sm font-bold text-primary-dark">{lang === 'en' ? item.name : (item.nameBn || item.name)}</p>
                        <p className="text-xs text-muted">{item.description?.slice(0, 60) || ''}</p>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-accent">BDT {item.priceBdt}</span>
                    </button>
                  ))}
                  {shownItems.length === 0 && <p className="col-span-full py-8 text-center text-sm text-muted">{L('No items match your search.', 'আপনার খোঁজে কোনো আইটেম পাওয়া যায়নি।')}</p>}
                </div>
              </div>
            </div>

            <div ref={cartRef} className="lg:col-span-5 rounded-2xl border border-border bg-surface p-5 lg:sticky lg:top-24 lg:max-h-[80vh] lg:overflow-y-auto scrollbar-thin">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-primary-dark">{L('Your order', 'আপনার অর্ডার')}</h2>
                  <p className="text-xs text-muted">{cartCount > 0 ? L(`${cartCount} item(s)`, `${cartCount} আইটেম`) : L('Nothing added yet', 'এখনো কিছু যোগ করা হয়নি')}</p>
                </div>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { if (window.confirm(L('Clear all items from your order?', 'অর্ডার থেকে সব আইটেম মুছে ফেলবেন?'))) setCart([]); }}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold text-muted hover:bg-rose-50 hover:text-rose-700"
                  >
                    {L('Clear', 'মুছুন')}
                  </button>
                )}
              </div>
              <div className="mt-4 space-y-2">
                {cart.length === 0 && <p className="text-sm text-muted">{L('Tap an item on the menu to add it here.', 'মেনু থেকে আইটেমে ট্যাপ করে এখানে যোগ করুন।')}</p>}
                {cart.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl bg-background p-3">
                    <div className="min-w-0"><p className="truncate text-sm font-semibold">{c.name}</p><p className="text-xs text-muted">BDT {c.priceBdt} × {c.quantity}</p></div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => changeQty(c.id, -1)} aria-label={L(`Remove one ${c.name}`, `${c.name} একটি কমান`)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-sm">−</button>
                      <span className="w-6 text-center text-sm" aria-live="polite">{c.quantity}</span>
                      <button type="button" onClick={() => changeQty(c.id, 1)} aria-label={L(`Add one more ${c.name}`, `${c.name} আর একটি যোগ করুন`)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-sm">+</button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 space-y-3 border-t border-border pt-4">
                <div className="flex gap-2">
                  <input value={couponCode} onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponDiscount(0); }} placeholder={L('Coupon code (optional)', 'কুপন কোড (ঐচ্ছিক)')} className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3.5 sm:px-4 py-2.5 text-sm outline-none focus:border-accent" />
                  <button type="button" onClick={applyCoupon} disabled={!couponCode.trim() || !subtotal} className="shrink-0 rounded-xl border border-border px-4 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">{L('Apply', 'প্রয়োগ')}</button>
                </div>
                {couponDiscount > 0 && <p className="text-xs font-semibold text-emerald-700">{L('Coupon discount', 'কুপন ছাড়')}: BDT {couponDiscount}</p>}
                {points > 0 && (
                  <label className="block text-xs font-bold text-muted">{L(`Use loyalty points (you have ${points})`, `লয়্যালটি পয়েন্ট ব্যবহার করুন (আপনার আছে ${points})`)}
                    <input type="number" inputMode="numeric" min={0} max={Math.min(points, Math.floor(subtotal * 0.2))} value={usePoints} onChange={(e) => setUsePoints(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-accent" />
                  </label>
                )}
                <label className="block text-xs font-bold text-muted">
                  {L('Note', 'নোট')} <span className="font-normal">{L('(optional)', '(ঐচ্ছিক)')}</span>
                  <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('E.g. less sugar, no ice…', 'যেমন: চিনি কম, বরফ ছাড়া…')} maxLength={500} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-accent" />
                </label>

                <div>
                  <p className="mb-1.5 text-xs font-bold text-muted">{L('Payment method', 'পেমেন্ট পদ্ধতি')}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setPayMethod('SHOP')} className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${method === 'SHOP' ? 'border-accent bg-accent/10' : 'border-border'}`}>{L('Pay at shop', 'দোকানে দেব')}</button>
                    <button type="button" onClick={() => setPayMethod('ONLINE')} disabled={!onlineOk} className={`rounded-xl border px-3 py-2.5 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed ${method === 'ONLINE' ? 'border-accent bg-accent/10' : 'border-border'}`}>{L('Pay online', 'অনলাইনে দেব')}</button>
                  </div>
                  {!onlineOk && <p className="mt-1.5 text-[11px] text-muted">{L('Online payment is unavailable right now — pay at the shop.', 'এখন অনলাইন পেমেন্ট চালু নেই — দোকানে পরিশোধ করুন।')}</p>}
                </div>

                <div className="flex items-center justify-between border-t border-border pt-3 text-sm"><span className="text-muted">{L('Total', 'মোট')}</span><span className="text-xl font-bold text-primary-dark">BDT {total}</span></div>

                <button type="button" onClick={checkout} disabled={busy || !cart.length || !tableCode || phoneInvalid || emailInvalid} className="w-full rounded-xl bg-primary-dark py-3.5 text-sm font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed">
                  {busy ? L('Placing order…', 'অর্ডার হচ্ছে…') : L('Place order & get token', 'অর্ডার দিন ও টোকেন পান')}
                </button>
                {(!tableCode || !cart.length || phoneInvalid || emailInvalid) && (
                  <p className="text-center text-[11px] text-muted">
                    {!tableCode
                      ? L('Select your table to continue.', 'চালিয়ে যেতে আপনার টেবিল বেছে নিন।')
                      : !cart.length
                        ? L('Add at least one item to continue.', 'চালিয়ে যেতে অন্তত একটি আইটেম যোগ করুন।')
                        : phoneInvalid
                          ? L('Fix the phone number to continue.', 'চালিয়ে যেতে ফোন নম্বর ঠিক করুন।')
                          : L('Fix the email address to continue.', 'চালিয়ে যেতে ইমেইল ঠিকানাটি ঠিক করুন।')}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter lang={lang} />
    </div>
  );
}
