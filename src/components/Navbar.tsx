'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { CoffeeIcon, GlobeIcon, ShoppingBagIcon, XIcon } from './Icons';

interface NavbarProps {
  lang: 'en' | 'bn';
  onToggleLang: () => void;
  cartCount: number;
  cartTotal: number;
  onOpenCart: () => void;
}

export default function Navbar({ lang, onToggleLang, cartCount, cartTotal, onOpenCart }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const en = lang === 'en';
  const links = [
    { href: '/', t: en ? 'Home' : 'হোম' },
    { href: '/#menu', t: en ? 'Menu' : 'মেনু' },
    { href: '/book', t: en ? 'Book a Table' : 'টেবিল বুক' },
    { href: '/order', t: en ? 'Order Now' : 'অর্ডার করুন' },
    { href: '/booking/lookup', t: en ? 'Find Booking' : 'টোকেন খুঁজুন' },
    { href: '/account', t: en ? 'Account' : 'অ্যাকাউন্ট' },
  ];

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    setMobileOpen(false);
    if (typeof window === 'undefined') return;
    const url = new URL(href, window.location.origin);
    if (url.pathname !== window.location.pathname || !url.hash) return;
    const el = document.querySelector(url.hash);
    if (!el) return;
    e.preventDefault();
    const nav = document.querySelector('header');
    const offset = (nav?.getBoundingClientRect().height || 72) + 8;
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    window.history.replaceState(null, '', url.hash);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#140d09]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-2 px-4 py-3 sm:px-5 sm:py-3.5 lg:px-8">
        <Link href="/" className="flex items-center gap-2 shrink-0" onClick={() => setMobileOpen(false)}>
          <span className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-accent text-[#1e1610]">
            <CoffeeIcon className="h-4 w-4 sm:h-5 sm:w-5" />
          </span>
          <span className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#f6ebdd]">
            Brew <span className="text-accent">&amp;</span> Book
          </span>
        </Link>

        <nav className="hidden items-center gap-6 lg:gap-8 md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={(e) => handleNavClick(e, l.href)}
              className="text-sm font-medium text-[#d9c7b3] transition-colors hover:text-white whitespace-nowrap"
            >
              {l.t}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleLang}
            className="flex items-center gap-1.5 rounded-full border border-white/15 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#e8d9c6] transition hover:border-accent hover:text-white cursor-pointer"
            aria-label="Toggle language"
          >
            <GlobeIcon className="h-3.5 w-3.5" />
            <span>{en ? 'বাংলা' : 'EN'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            className="relative flex items-center gap-1.5 sm:gap-2 rounded-full bg-accent px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-bold text-[#1e1610] transition hover:brightness-110 cursor-pointer"
            aria-label={en ? 'Open order' : 'অর্ডার দেখুন'}
          >
            <ShoppingBagIcon className="h-4 w-4" />
            <span className="hidden sm:inline">
              {cartCount > 0 ? `${en ? 'BDT' : '৳'} ${cartTotal}` : en ? 'My Order' : 'অর্ডার'}
            </span>
            {cartCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#1e1610] px-1 text-[10px] text-accent">
                {cartCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-[#e8d9c6] transition hover:border-accent hover:text-white md:hidden cursor-pointer"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? (
              <XIcon className="h-4 w-4" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav className="border-t border-white/10 bg-[#1a110c] px-4 py-3 md:hidden animate-fade-in">
          <div className="grid grid-cols-2 gap-2">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={(e) => handleNavClick(e, l.href)}
                className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs font-semibold text-[#f6ebdd] transition hover:border-accent/50 hover:text-accent"
              >
                {l.t}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
