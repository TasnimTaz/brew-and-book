'use client';

import { useSyncExternalStore } from 'react';
import type { CartItem } from '@/types';

// Cart is shared between the landing page menu and /book, and kept per browser tab.
// sessionStorage is intentional: closing the tab clears the cart.
const CART_KEY = 'brew-cart-v1';
const MAX_LINES = 50;
const MAX_QTY = 20;

const EMPTY: CartItem[] = [];
let snapshot: CartItem[] | null = null;
const listeners = new Set<() => void>();

function toCartItem(value: unknown): CartItem | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const menuItemId = Number(raw.menuItemId);
  const priceBdt = Number(raw.priceBdt);
  const quantity = Math.floor(Number(raw.quantity));
  const id = typeof raw.id === 'string' ? raw.id : '';
  const name = typeof raw.name === 'string' ? raw.name : '';
  if (!Number.isInteger(menuItemId) || menuItemId <= 0) return null;
  if (!id || !name) return null;
  if (!Number.isFinite(priceBdt) || priceBdt < 0) return null;
  if (!Number.isFinite(quantity) || quantity < 1) return null;

  let selectedOptions: Record<string, string> | undefined;
  if (raw.selectedOptions && typeof raw.selectedOptions === 'object') {
    const clean = Object.entries(raw.selectedOptions as Record<string, unknown>)
      .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
      .map(([k, v]) => [k.slice(0, 40), String(v).slice(0, 60)]);
    if (clean.length > 0) selectedOptions = Object.fromEntries(clean);
  }

  return {
    id: id.slice(0, 120),
    menuItemId,
    name: name.slice(0, 120),
    nameBn: typeof raw.nameBn === 'string' ? raw.nameBn.slice(0, 120) : null,
    priceBdt: Math.round(priceBdt),
    quantity: Math.min(MAX_QTY, quantity),
    ...(selectedOptions ? { selectedOptions } : {}),
  };
}

function sanitize(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return EMPTY;
  return value
    .map(toCartItem)
    .filter((item): item is CartItem => item !== null)
    .slice(0, MAX_LINES);
}

function readStorage(): CartItem[] {
  if (typeof window === 'undefined') return EMPTY;
  try {
    return sanitize(JSON.parse(window.sessionStorage.getItem(CART_KEY) || '[]'));
  } catch {
    return EMPTY;
  }
}

function getSnapshot(): CartItem[] {
  if (typeof window === 'undefined') return EMPTY;
  if (snapshot === null) snapshot = readStorage();
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribe to the shared cart. Uses an empty snapshot on the server. */
export function useCart(): CartItem[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

/** Replace/update the cart and persist it for the current tab. */
export function writeCart(next: CartItem[] | ((prev: CartItem[]) => CartItem[])): void {
  if (typeof window === 'undefined') return;
  const prev = getSnapshot();
  const value = sanitize(typeof next === 'function' ? next(prev) : next);
  snapshot = value;
  try {
    if (value.length === 0) window.sessionStorage.removeItem(CART_KEY);
    else window.sessionStorage.setItem(CART_KEY, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode / quota); the in-memory cart still works.
  }
  for (const listener of [...listeners]) listener();
}

export function clearCart(): void {
  writeCart([]);
}
