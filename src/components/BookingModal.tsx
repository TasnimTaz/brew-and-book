'use client';

import React, { useEffect, useState } from 'react';
import { CartItem, Table, TimeSlot } from '@/types';
import { clearCart } from '@/lib/cart-store';
import { isBdPhone, isEmail } from '@/lib/validate';
import { XIcon } from './Icons';

type BookingResult = { token: string; [key: string]: unknown };
type Props = {
  open: boolean; onClose: () => void; lang: 'en' | 'bn';
  cart: CartItem[]; selectedTable: Table | null; selectedDate: string; selectedSlot: TimeSlot | null;
  initialNote?: string;
  onSuccess: (booking: BookingResult) => void;
};
type PayMethod = 'SHOP' | 'ONLINE';

export default function BookingModal({ open, onClose, lang, cart, selectedTable, selectedDate, selectedSlot, initialNote, onSuccess }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [guests, setGuests] = useState(selectedTable?.seats || 2);
  const [note, setNote] = useState(initialNote || '');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [verification, setVerification] = useState<{phone:string;exp:number;sig:string} | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [payMethod, setPayMethod] = useState<PayMethod>('SHOP');
  const [gateway, setGateway] = useState<{ online: boolean; depositBdt: number }>({ online: false, depositBdt: 100 });
  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [points, setPoints] = useState(0);
  const [usePoints, setUsePoints] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch('/api/payments/config').then((r) => r.json()).then((d) => { if (active) setGateway({ online: !!d.online, depositBdt: Number(d.depositBdt) || 100 }); }).catch(() => {});
    fetch('/api/customer/me').then((r) => r.ok ? r.json() : null).then((d) => { if (active && d?.user) setPoints(Number(d.user.loyaltyPoints) || 0); }).catch(() => {});
    return () => { active = false; };
  }, [open]);

  // Resend cooldown ticker. State updates happen inside the interval callback.
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setInterval(() => {
      setResendIn((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendIn]);

  if (!open) return null;
  const subtotal = cart.reduce((s, c) => s + c.priceBdt * c.quantity, 0);
  const loyaltyUsed = Math.min(Math.max(0, Math.floor(usePoints)), points, Math.floor(subtotal * 0.2));
  const total = Math.max(0, subtotal - couponDiscount - loyaltyUsed);
  const onlineAmount = total > 0 ? total : gateway.depositBdt;
  const L = (en: string, bn: string) => lang === 'en' ? en : bn;
  const method: PayMethod = gateway.online ? payMethod : 'SHOP';
  const maxGuests = selectedTable?.seats || 20;
  const phoneValid = isBdPhone(phone);
  const nameValid = name.trim().length >= 2;
  const emailValid = !email.trim() || isEmail(email);

  const sendOtp = async () => {
    if (!phoneValid) { setError(L('Enter a valid mobile number first.', 'আগে সঠিক মোবাইল নম্বর দিন।')); return; }
    setError(''); setBusy('send');
    try {
      const res = await fetch('/api/otp/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send OTP');
      setOtpSent(true);
      setResendIn(60);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Failed to send OTP'); } finally { setBusy(''); }
  };

  const verifyOtp = async () => {
    if (otp.length !== 6) return;
    setError(''); setBusy('verify');
    try {
      const res = await fetch('/api/otp/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, code: otp }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid OTP');
      setVerification(data.verification);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Invalid OTP'); } finally { setBusy(''); }
  };

  const applyCoupon = async () => {
    setError('');
    try {
      const res = await fetch('/api/coupons/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: couponCode, subtotalBdt: subtotal }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid coupon');
      setCouponDiscount(Number(data.discountBdt) || 0);
    } catch (e: unknown) { setCouponDiscount(0); setError(e instanceof Error ? e.message : 'Invalid coupon'); }
  };

  const confirm = async () => {
    setError('');
    if (!selectedTable || !selectedSlot) { setError(L('Choose a table and time slot first.', 'আগে টেবিল ও সময় বেছে নিন।')); return; }
    if (!nameValid) { setError(L('Enter your full name (at least 2 characters).', 'পুরো নাম দিন (কমপক্ষে ২ অক্ষর)।')); return; }
    if (!phoneValid) { setError(L('Enter a valid mobile number like 01712345678.', '01712345678 এর মতো সঠিক মোবাইল নম্বর দিন।')); return; }
    if (!verification) { setError(L('Verify your mobile number with the 6-digit code.', '৬ সংখ্যার কোড দিয়ে মোবাইল নম্বর যাচাই করুন।')); return; }
    if (!emailValid) { setError(L('Enter a valid email address or leave it blank.', 'সঠিক ইমেইল দিন, অথবা খালি রাখুন।')); return; }
    setBusy('book');
    try {
      const res = await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        tableId: selectedTable.id, slotId: selectedSlot.id, date: selectedDate, guests, name: name.trim(), phone, email: email.trim(), note,
        paymentMethod: method,
        cart: cart.map(c => ({ menuItemId: c.menuItemId, quantity: c.quantity, selectedOptions: c.selectedOptions })),
        verification,
        couponCode,
        loyaltyPoints: loyaltyUsed,
      })});
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Booking failed');
      if (data.booking?.paymentUrl) { clearCart(); window.location.assign(String(data.booking.paymentUrl)); return; }
      onSuccess(data.booking);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Booking failed'); } finally { setBusy(''); }
  };

  const optionClass = (active: boolean) =>
    `flex-1 rounded-2xl border px-4 py-3 text-left transition cursor-pointer ${active ? 'border-accent bg-accent/10 ring-1 ring-accent' : 'border-border bg-background hover:border-accent'}`;

  const missing: string[] = [];
  if (!nameValid) missing.push(L('full name', 'পুরো নাম'));
  if (!phoneValid) missing.push(L('valid mobile number', 'সঠিক মোবাইল নম্বর'));
  else if (!verification) missing.push(L('mobile verification', 'মোবাইল যাচাই'));
  if (!emailValid) missing.push(L('a valid email (or leave it blank)', 'সঠিক ইমেইল (বা খালি রাখুন)'));

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-primary-dark/40 p-0 sm:p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative w-full sm:max-w-xl bg-surface sm:rounded-3xl rounded-t-3xl shadow-2xl max-h-[92vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h3 className="font-display text-2xl font-semibold text-primary-dark">{L('Confirm Booking','বুকিং নিশ্চিত করুন')}</h3>
            <p className="text-sm text-muted mt-1">{selectedTable?.code} · {selectedDate} · {selectedSlot?.label}</p>
          </div>
          <button onClick={onClose} aria-label={L('Close','বন্ধ করুন')} className="rounded-xl p-2 text-muted hover:bg-surface-alt cursor-pointer"><XIcon className="h-5 w-5"/></button>
        </div>

        <div className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-primary-dark">
              {L('Full name', 'পুরো নাম')} <span className="text-rose-600" aria-hidden>*</span>
            </span>
            <input
              value={name}
              onChange={e=>setName(e.target.value)}
              placeholder={L('e.g. Rahim Ahmed','যেমন: রহিম আহমেদ')}
              autoComplete="name"
              aria-required="true"
              maxLength={120}
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-primary-dark">
              {L('Guests', 'অতিথি')} <span className="text-rose-600" aria-hidden>*</span>
              <span className="ml-1 font-normal text-muted">{L(`(max ${maxGuests})`, `(সর্বোচ্চ ${maxGuests})`)}</span>
            </span>
            <input
              value={guests}
              onChange={e=>setGuests(Math.min(maxGuests, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
              type="number"
              inputMode="numeric"
              min={1}
              max={maxGuests}
              aria-required="true"
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-primary-dark">
              {L('Mobile number', 'মোবাইল নম্বর')} <span className="text-rose-600" aria-hidden>*</span>
            </span>
            <div className="flex gap-2">
              <input
                value={phone}
                onChange={e=>{setPhone(e.target.value); setVerification(null); setOtpSent(false); setResendIn(0); setOtp('');}}
                placeholder="01712345678"
                inputMode="tel"
                autoComplete="tel"
                aria-required="true"
                aria-invalid={phone.length > 0 && !phoneValid}
                className={`min-w-0 flex-1 rounded-xl border bg-background px-3.5 sm:px-4 py-3 text-sm outline-none focus:border-accent ${phone.length > 0 && !phoneValid ? 'border-rose-300' : 'border-border'}`}
              />
              <button
                type="button"
                onClick={sendOtp}
                disabled={busy==='send' || !phoneValid || resendIn > 0 || !!verification}
                className="shrink-0 rounded-xl px-3.5 sm:px-4 py-3 text-xs sm:text-sm font-semibold bg-primary-dark text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {verification
                  ? L('Verified', 'যাচাই হয়েছে')
                  : busy==='send'
                    ? L('Sending…', 'পাঠানো হচ্ছে…')
                    : resendIn > 0
                      ? L(`Resend in ${resendIn}s`, `${resendIn} সেকেন্ড পর`)
                      : otpSent
                        ? L('Resend code', 'আবার পাঠান')
                        : L('Send code', 'কোড পাঠান')}
              </button>
            </div>
            <span className="mt-1 block text-[11px] text-muted">
              {L('We text a 6-digit code to this number to confirm your booking.', 'বুকিং নিশ্চিত করতে এই নম্বরে ৬ সংখ্যার কোড পাঠানো হবে।')}
            </span>
            {phone.length > 0 && !phoneValid && (
              <span className="mt-1 block text-[11px] font-semibold text-rose-600">
                {L('Enter a valid number like 01712345678.', '01712345678 এর মতো সঠিক নম্বর দিন।')}
              </span>
            )}
          </label>

          {otpSent && !verification && (
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-primary-dark">{L('6-digit code', '৬ সংখ্যার কোড')}</span>
              <div className="flex gap-2">
                <input
                  value={otp}
                  onChange={e=>setOtp(e.target.value.replace(/\D/g,'').slice(0,6))}
                  placeholder="000000"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-required="true"
                  className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3.5 sm:px-4 py-3 text-sm tracking-[0.35em] outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={verifyOtp}
                  disabled={busy==='verify' || otp.length!==6}
                  className="shrink-0 rounded-xl px-3.5 sm:px-4 py-3 text-xs sm:text-sm font-semibold border border-border hover:bg-surface-alt disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {busy==='verify'?L('Verifying…','যাচাই হচ্ছে…'):L('Verify','যাচাই করুন')}
                </button>
              </div>
              <span className="mt-1 block text-[11px] text-muted">{L('Didn’t get it? Wait for the timer, then resend.', 'কোড আসেনি? টাইমার শেষ হলে আবার পাঠান।')}</span>
            </label>
          )}

          {verification && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
              {L('Mobile number verified.', 'মোবাইল নম্বর যাচাই হয়েছে।')}
            </p>
          )}

          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-primary-dark">
              {L('Email', 'ইমেইল')} <span className="font-normal text-muted">{L('(optional)', '(ঐচ্ছিক)')}</span>
            </span>
            <input
              value={email}
              onChange={e=>setEmail(e.target.value)}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder={L('For a confirmation email','কনফার্মেশন ইমেইলের জন্য')}
              aria-invalid={!emailValid}
              className={`w-full rounded-xl border bg-background px-4 py-3 text-sm outline-none focus:border-accent ${emailValid ? 'border-border' : 'border-rose-300'}`}
            />
            {!emailValid && <span className="mt-1 block text-[11px] font-semibold text-rose-600">{L('That email address looks incomplete.', 'ইমেইল ঠিকানাটি সম্পূর্ণ মনে হচ্ছে না।')}</span>}
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-primary-dark">
              {L('Special note', 'বিশেষ নোট')} <span className="font-normal text-muted">{L('(optional)', '(ঐচ্ছিক)')}</span>
            </span>
            <textarea value={note} onChange={e=>setNote(e.target.value)} placeholder={L('Allergies, celebrations, seating preference…','অ্যালার্জি, বিশেষ অনুষ্ঠান, বসার পছন্দ…')} maxLength={500} className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent" rows={2} />
          </label>

          <div className="space-y-2 rounded-2xl border border-border bg-background p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">{L('Savings','সাশ্রয়')} <span className="font-normal normal-case tracking-normal">{L('(optional)', '(ঐচ্ছিক)')}</span></p>
            <div className="flex gap-2">
              <input value={couponCode} onChange={(e)=>{setCouponCode(e.target.value.toUpperCase()); setCouponDiscount(0);}} placeholder={L('Coupon code','কুপন কোড')} className="min-w-0 flex-1 rounded-xl border border-border bg-surface px-3.5 sm:px-4 py-2.5 text-sm outline-none focus:border-accent" />
              <button type="button" onClick={applyCoupon} disabled={!couponCode.trim() || !subtotal} className="shrink-0 rounded-xl border border-border px-4 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">{L('Apply','প্রয়োগ')}</button>
            </div>
            {couponDiscount > 0 && <p className="text-xs font-semibold text-emerald-700">{L('Coupon discount','কুপন ছাড়')}: BDT {couponDiscount}</p>}
            {points > 0 && (
              <label className="block text-xs font-bold text-muted">{L(`Use loyalty points (you have ${points})`, `লয়্যালটি পয়েন্ট ব্যবহার করুন (আপনার আছে ${points})`)}
                <input type="number" inputMode="numeric" min={0} max={Math.min(points, Math.floor(subtotal * 0.2))} value={usePoints} onChange={(e)=>setUsePoints(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="mt-1 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm outline-none focus:border-accent" />
                <span className="mt-1 block text-[11px] font-normal text-muted">{L('1 point = BDT 1 off, up to 20% of the order.','১ পয়েন্ট = ১ টাকা ছাড়, সর্বোচ্চ অর্ডারের ২০%।')}</span>
              </label>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">{L('Payment','পেমেন্ট')}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={() => setPayMethod('SHOP')} className={optionClass(method === 'SHOP')}>
                <span className="block text-sm font-bold text-primary-dark">{L('Pay at shop','শপে পেমেন্ট')}</span>
                <span className="block text-[11px] text-muted">{L('Table is confirmed right away','সাথে সাথে টেবিল কনফার্ম')}</span>
              </button>
              {gateway.online && (
                <button type="button" onClick={() => setPayMethod('ONLINE')} className={optionClass(method === 'ONLINE')}>
                  <span className="block text-sm font-bold text-primary-dark">{L('Pay online','অনলাইনে পেমেন্ট')} · BDT {onlineAmount}</span>
                  <span className="block text-[11px] text-muted">{L('bKash, Nagad, Rocket, cards', 'বিকাশ, নগদ, রকেট, কার্ড')}</span>
                </button>
              )}
            </div>
            {method === 'ONLINE' && (
              <p className="mt-2 text-[11px] text-muted">
                {total > 0 ? L('You pay your pre-order total now.', 'প্রি-অর্ডারের মোট টাকা এখন পরিশোধ করবেন।') : L('A small deposit confirms your table; the rest is paid at the shop.', 'টেবিল নিশ্চিত করতে অল্প ডিপোজিট দিতে হয়; বাকিটা শপে দেবেন।')}
                {' '}{L('Your table is held for 10 minutes while you pay.', 'পেমেন্টের সময় ১০ মিনিট টেবিল ধরে রাখা হবে।')}
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-background border border-border-light p-4 text-sm">
            <div className="flex justify-between"><span className="text-muted">{L('Items','আইটেম')}</span><span>{cart.reduce((s,c)=>s+c.quantity,0)}</span></div>
            <div className="flex justify-between mt-1"><span className="text-muted">{L('Subtotal','সাবটোটাল')}</span><span className="font-bold text-primary-dark">BDT {subtotal}</span></div>
            {(couponDiscount > 0 || loyaltyUsed > 0) && <div className="flex justify-between mt-1 text-emerald-700"><span>{L('Discounts','ছাড়')}</span><span>- BDT {couponDiscount + loyaltyUsed}</span></div>}
            <div className="flex justify-between mt-1"><span className="text-muted">{L('Pre-order total','প্রি-অর্ডার মোট')}</span><span className="font-bold text-primary-dark">BDT {total}</span></div>
            <div className="flex justify-between mt-1"><span className="text-muted">{L('Pay now','এখন পরিশোধ')}</span><span className="font-bold text-primary-dark">{method === 'ONLINE' ? `BDT ${onlineAmount}` : L('Nothing (pay at shop)','কিছু নয় (শপে পরিশোধ)')}</span></div>
          </div>

          {error && <div role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</div>}

          <button
            type="button"
            onClick={confirm}
            disabled={!verification || !nameValid || !phoneValid || !emailValid || !selectedTable || !selectedSlot || busy==='book'}
            className="w-full btn-primary rounded-2xl px-6 py-3.5 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {busy==='book' ? L('Please wait…','অপেক্ষা করুন…') : method === 'ONLINE' ? L(`Continue to payment · BDT ${onlineAmount}`, `পেমেন্টে যান · BDT ${onlineAmount}`) : L('Confirm Booking & Get Token','বুকিং নিশ্চিত করুন ও টোকেন নিন')}
          </button>
          {missing.length > 0 && (
            <p className="text-[11px] text-muted text-center">
              {L('To continue, add: ', 'চালিয়ে যেতে দিন: ')}{missing.join(L(', ', ', '))}.
            </p>
          )}
          <p className="text-[11px] text-muted text-center">{L('Free cancellation up to 2 hours before slot.','স্লটের ২ ঘণ্টা আগে পর্যন্ত বিনা খরচে বাতিল করা যায়।')}</p>
        </div>
      </div>
    </div>
  );
}
