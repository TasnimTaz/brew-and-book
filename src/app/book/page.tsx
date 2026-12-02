'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import Navbar from '@/components/Navbar';
import SlotSelector from '@/components/SlotSelector';
import FloorPlan from '@/components/FloorPlan';
import TableMenuPanel from '@/components/TableMenuPanel';
import CartBar from '@/components/CartBar';
import BookingModal from '@/components/BookingModal';
import { CheckIcon } from '@/components/Icons';
import { SiteFooter } from '@/components/Landing';
import { Table, TimeSlot, MenuCategory, MenuItem, CartItem } from '@/types';
import { useCart, writeCart } from '@/lib/cart-store';

// Use Bangladesh time everywhere so the UI agrees with the booking API.
function bdNow() {
  return new Date(Date.now() + 6 * 3600_000);
}

function isSlotInFuture(dateStr: string, slot: TimeSlot) {
  return new Date(`${dateStr}T${slot.start}:00+06:00`).getTime() > Date.now();
}

function getUpcomingDates() {
  const dates = [];
  const today = bdNow();
  const dayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  for (let i = 0; i < 7; i++) {
    const d = new Date(today.getTime() + i * 86400_000);
    const dateStr = d.toISOString().slice(0, 10);
    const label = `${d.getUTCDate()} ${d.toLocaleString('default', { month: 'short', timeZone: 'UTC' })}`;
    const dayName = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayNamesEn[d.getUTCDay()];

    dates.push({ dateStr, label, dayName });
  }
  return dates;
}

export default function Home() {
  const router = useRouter();
  const [lang, setLang] = useState<'en' | 'bn'>('en');
  const [tables, setTables] = useState<Table[]>([]);
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const upcomingDates = useMemo(() => getUpcomingDates(), []);
  const [selectedDate, setSelectedDate] = useState<string>(upcomingDates[0].dateStr);
  const [selectedSlotId, setSelectedSlotId] = useState<number | null>(null);
  const [selectedSeats, setSelectedSeats] = useState<number | 'all'>('all');
  const [selectedZone, setSelectedZone] = useState<string>('all');

  const [selectedTable, setSelectedTable] = useState<Table | null>(null);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  const cart = useCart();
  const [orderNote, setOrderNote] = useState('');
  const [isCartModalOpen, setIsCartModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  useEffect(() => {
    async function loadInitialData() {
      try {
        setIsLoading(true);
        const [slotsRes, menuRes, tablesRes] = await Promise.all([
          fetch('/api/slots').then((r) => r.json()),
          fetch('/api/menu').then((r) => r.json()),
          fetch('/api/tables').then((r) => r.json()),
        ]);

        if (slotsRes.slots?.length > 0) {
          setSlots(slotsRes.slots);
        }
        if (menuRes.categories && menuRes.items) {
          setCategories(menuRes.categories);
          setMenuItems(menuRes.items);
        }
        if (tablesRes.tables) {
          setTables(tablesRes.tables);
        }
      } catch (err) {
        console.error('Failed to load initial data', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadInitialData();
  }, []);

  // If today's slots are all over, show tomorrow instead of offering started slots.
  const effectiveDate = useMemo(() => {
    if (slots.length === 0) return selectedDate;
    const hasFuture = slots.some((s) => isSlotInFuture(selectedDate, s));
    if (!hasFuture && selectedDate === upcomingDates[0].dateStr && upcomingDates[1]) {
      return upcomingDates[1].dateStr;
    }
    return selectedDate;
  }, [slots, selectedDate, upcomingDates]);

  const bookableSlots = useMemo(
    () => slots.filter((s) => isSlotInFuture(effectiveDate, s)),
    [slots, effectiveDate]
  );
  const bookableSlotIds = useMemo(() => bookableSlots.map((s) => s.id), [bookableSlots]);
  const disabledDateStrs = useMemo(
    () => upcomingDates
      .filter((d) => !slots.some((s) => isSlotInFuture(d.dateStr, s)))
      .map((d) => d.dateStr),
    [slots, upcomingDates]
  );

  // Derived selection: never use a started slot, even if state still points at one.
  const activeSlotId = useMemo(() => {
    if (selectedSlotId && bookableSlots.some((s) => s.id === selectedSlotId)) return selectedSlotId;
    return bookableSlots[0]?.id ?? null;
  }, [bookableSlots, selectedSlotId]);

  useEffect(() => {
    if (!effectiveDate || !activeSlotId) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/tables?date=${effectiveDate}&slotId=${activeSlotId}`, { signal: controller.signal });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (data.tables) {
          setTables(data.tables);
          setSelectedTable((prev) => {
            if (!prev) return null;
            const fresh = data.tables.find((t: Table) => t.id === prev.id);
            return fresh && (fresh.status || 'AVAILABLE') === 'AVAILABLE' ? fresh : null;
          });
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') console.error('Failed to fetch table statuses', err);
      }
    })();
    return () => controller.abort();
  }, [effectiveDate, activeSlotId]);

  const socketRef = useRef<Socket | null>(null);
  useEffect(() => {
    if (!effectiveDate || !activeSlotId) return;
    if (!socketRef.current) socketRef.current = io({ path: '/socket.io' });
    const socket = socketRef.current;
    socket.emit('join-slot', { date: effectiveDate, slotId: activeSlotId });
    const onUpdate = (payload: { date: string; slotId: number }) => {
      if (payload?.date === effectiveDate && Number(payload?.slotId) === Number(activeSlotId)) {
        void fetch(`/api/tables?date=${effectiveDate}&slotId=${activeSlotId}`).then(r=>r.json()).then(data=>{ if(data.tables){ setTables(data.tables); setSelectedTable(prev=>{if(!prev)return null;const fresh=data.tables.find((t:Table)=>t.id===prev.id);return fresh&&(fresh.status||'AVAILABLE')==='AVAILABLE'?fresh:null;}); }}).catch(()=>{});
      }
    };
    socket.on('booking.updated', onUpdate);
    return () => {
      socket.emit('leave-slot', { date: effectiveDate, slotId: activeSlotId });
      socket.off('booking.updated', onUpdate);
    };
  }, [effectiveDate, activeSlotId]);

  useEffect(() => () => { socketRef.current?.disconnect(); socketRef.current = null; }, []);

  const zones = useMemo(() => {
    const set = new Set<string>();
    tables.forEach((t) => {
      if (t.zone) set.add(t.zone);
    });
    return Array.from(set);
  }, [tables]);

  const counts = useMemo(() => {
    let available = 0;
    let held = 0;
    let booked = 0;
    let unavailable = 0;
    tables.forEach((t) => {
      const status = t.status || 'AVAILABLE';
      if (status === 'AVAILABLE') available++;
      else if (status === 'HELD') held++;
      else if (status === 'BOOKED' || status === 'OCCUPIED') booked++;
      else unavailable++;
    });
    return { available, held, booked, unavailable };
  }, [tables]);

  const activeSlot = useMemo(
    () => slots.find((s) => s.id === activeSlotId) || null,
    [slots, activeSlotId]
  );

  const handleSelectTable = (table: Table) => {
    if ((table.status || 'AVAILABLE') !== 'AVAILABLE') {
      showToast(lang === 'en' ? 'That table is not available' : 'টেবিলটি খালি নেই');
      return;
    }
    setSelectedTable(table);
    setIsMobileDrawerOpen(true);
  };

  const handleAddToCart = (item: MenuItem, selectedOptions?: Record<string, string>) => {
    const optHash = selectedOptions ? JSON.stringify(selectedOptions) : '';
    const cartItemId = `${item.id}-${optHash}`;

    writeCart((prev) => {
      const existing = prev.find((c) => c.id === cartItemId);
      if (existing) {
        return prev.map((c) =>
          c.id === cartItemId ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        {
          id: cartItemId,
          menuItemId: item.id,
          name: item.name,
          nameBn: item.nameBn,
          priceBdt: item.priceBdt,
          quantity: 1,
          selectedOptions,
        },
      ];
    });
    showToast(
      lang === 'en' ? `Added ${item.name} to order` : `${item.name} অর্ডারে যোগ হয়েছে`
    );
  };

  const handleUpdateCartQty = (cartItemId: string, delta: number) => {
    writeCart((prev) =>
      prev
        .map((c) => {
          if (c.id === cartItemId) {
            const newQty = c.quantity + delta;
            return newQty > 0 ? { ...c, quantity: newQty } : null;
          }
          return c;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveCartItem = (cartItemId: string) => {
    writeCart((prev) => prev.filter((c) => c.id !== cartItemId));
  };

  const handleClearCart = () => {
    writeCart([]);
    setIsCartModalOpen(false);
  };

  const totalCartCount = cart.reduce((sum, c) => sum + c.quantity, 0);
  const totalCartAmount = cart.reduce((sum, c) => sum + c.priceBdt * c.quantity, 0);


  return (
    <div className="min-h-screen bg-[#140d09] text-foreground flex flex-col">
      <Navbar
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
        cartCount={totalCartCount}
        cartTotal={totalCartAmount}
        onOpenCart={() => setIsCartModalOpen(true)}
      />

      {toastMsg && (
        <div className="fixed top-20 right-4 sm:right-6 z-50 flex items-center gap-2 rounded-xl bg-primary-dark px-4 py-2.5 text-xs font-semibold text-white shadow-xl ring-1 ring-white/10 animate-in fade-in slide-in-from-top-2 duration-200">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white">
            <CheckIcon className="h-3 w-3" />
          </span>
          <span>{toastMsg}</span>
        </div>
      )}

      <main className={`flex-1 bg-[#f6f2ec] py-8 sm:py-14 ${cart.length > 0 ? 'pb-28' : ''}`}>
        <div className="mx-auto max-w-[1280px] px-4 sm:px-5 lg:px-8 mb-6 sm:mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-accent">{lang === 'en' ? 'Reserve your spot' : 'আপনার আসন রিজার্ভ করুন'}</p>
          <h1 className="font-display mt-2 text-3xl font-semibold text-primary-dark sm:text-5xl">{lang === 'en' ? 'Book a Table' : 'টেবিল বুক করুন'}</h1>
          <p className="mt-2 sm:mt-3 max-w-2xl text-sm text-muted">{lang === 'en' ? 'Pick a date, slot, and table in real time. Add menu items, verify with OTP, and get your booking token instantly.' : 'রিয়েল-টাইমে তারিখ, স্লট ও টেবিল বেছে নিন। মেনু আইটেম যোগ করুন, OTP দিয়ে যাচাই করুন এবং সাথে সাথে বুকিং টোকেন পান।'}</p>
        </div>
        <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 space-y-5">
          <SlotSelector
            dates={upcomingDates}
            disabledDateStrs={disabledDateStrs}
            selectedDate={effectiveDate}
            onSelectDate={(d) => { if (!disabledDateStrs.includes(d)) setSelectedDate(d); }}
            slots={slots}
            bookableSlotIds={bookableSlotIds}
            selectedSlotId={activeSlotId}
            onSelectSlot={(id) => setSelectedSlotId(id)}
            selectedSeats={selectedSeats}
            onSelectSeats={(seats) => setSelectedSeats(seats)}
            selectedZone={selectedZone}
            onSelectZone={(zone) => setSelectedZone(zone)}
            zones={zones}
            counts={counts}
            lang={lang}
          />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 xl:col-span-8">
              {isLoading ? (
                <div className="flex h-[540px] items-center justify-center rounded-2xl border border-border/80 bg-surface shadow-sm">
                  <div className="flex flex-col items-center gap-3">
                    <div className="h-8 w-8 animate-spin rounded-full border-3 border-primary border-t-transparent" />
                    <p className="text-xs font-semibold text-muted">
                      {lang === 'en' ? 'Loading live floor plan...' : 'লাইভ ফ্লোর প্ল্যান লোড হচ্ছে...'}
                    </p>
                  </div>
                </div>
              ) : (
                <FloorPlan
                  tables={tables}
                  selectedTable={selectedTable}
                  onSelectTable={handleSelectTable}
                  selectedSeats={selectedSeats}
                  selectedZone={selectedZone}
                  lang={lang}
                />
              )}
            </div>

            <div className="lg:col-span-5 xl:col-span-4">
              <TableMenuPanel
                tables={tables}
                selectedTable={selectedTable}
                onSelectTable={handleSelectTable}
                onClearTable={() => setSelectedTable(null)}
                isMobileOpen={isMobileDrawerOpen}
                onCloseMobile={() => setIsMobileDrawerOpen(false)}
                selectedSlot={activeSlot}
                selectedDate={effectiveDate}
                categories={categories}
                items={menuItems}
                cart={cart}
                onAddToCart={handleAddToCart}
                onUpdateCartQty={handleUpdateCartQty}
                onReviewOrder={() => setIsCartModalOpen(true)}
                onBookTableOnly={() => {
                  if (!selectedTable || (selectedTable.status || 'AVAILABLE') !== 'AVAILABLE') {
                    showToast(lang === 'en' ? 'Select an available table first' : 'আগে একটি খালি টেবিল বেছে নিন');
                    return;
                  }
                  if (!activeSlot) {
                    showToast(lang === 'en' ? 'Select a time slot' : 'একটি সময় স্লট বেছে নিন');
                    return;
                  }
                  setBookingOpen(true);
                }}
                lang={lang}
              />
            </div>
          </div>
        </div>
      </main>

      <CartBar
        cart={cart}
        selectedTable={selectedTable}
        selectedDate={effectiveDate}
        selectedSlot={activeSlot}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={handleClearCart}
        lang={lang}
        isOpen={isCartModalOpen}
        onToggleOpen={() => setIsCartModalOpen((prev) => !prev)}
        orderNote={orderNote}
        onNoteChange={setOrderNote}
        checkoutLabel={lang === 'en' ? 'Continue to confirm' : 'নিশ্চিত করতে এগিয়ে যান'}
        onCheckout={() => {
          if (!selectedTable || (selectedTable.status || 'AVAILABLE') !== 'AVAILABLE') { showToast(lang==='en'?'Select an available table first':'আগে একটি খালি টেবিল বেছে নিন'); return; }
          if (!activeSlot) { showToast(lang==='en'?'Select a time slot':'একটি সময় স্লট বেছে নিন'); return; }
          setIsCartModalOpen(false);
          setBookingOpen(true);
        }}
      />

      <BookingModal
        key={`${bookingOpen}-${selectedTable?.id || 'none'}`}
        open={bookingOpen}
        onClose={() => setBookingOpen(false)}
        lang={lang}
        cart={cart}
        selectedTable={selectedTable}
        selectedDate={effectiveDate}
        selectedSlot={activeSlot}
        initialNote={orderNote}
        onSuccess={(booking) => { setBookingOpen(false); writeCart([]); setOrderNote(''); setIsCartModalOpen(false); showToast(lang==='en'?'Booking confirmed!':'বুকিং নিশ্চিত হয়েছে!'); router.push(`/booking/${booking.token}`); }}
      />

      <SiteFooter lang={lang} />
    </div>
  );
}
