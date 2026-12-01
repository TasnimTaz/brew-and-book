import { PoolClient } from 'pg';

export type PricedItem = {
  menuItemId: number;
  name: string;
  nameBn: string | null;
  quantity: number;
  unitPriceBdt: number;
  options: unknown;
};

/** Prices every cart item from the database. Never trust prices sent by the browser. */
export async function priceCart(client: PoolClient, cart: unknown): Promise<PricedItem[]> {
  const items: PricedItem[] = [];
  if (!Array.isArray(cart)) return items;

  for (const raw of cart.slice(0, 40)) {
    const menuItemId = Number(raw?.menuItemId);
    const quantity = Math.max(1, Math.min(20, Number(raw?.quantity || 1)));
    if (!Number.isInteger(menuItemId) || !menuItemId) continue;

    const r = await client.query(
      `SELECT id, name, "nameBn", "priceBdt", available FROM "MenuItem" WHERE id=$1`,
      [menuItemId]
    );
    if (!r.rowCount || !r.rows[0].available) continue;

    const mi = r.rows[0];
    items.push({
      menuItemId: Number(mi.id),
      name: String(mi.name),
      nameBn: mi.nameBn ? String(mi.nameBn) : null,
      quantity,
      unitPriceBdt: Number(mi.priceBdt),
      options: raw?.selectedOptions ?? null,
    });
  }
  return items;
}

export function subtotalOf(items: PricedItem[]): number {
  return items.reduce((sum, item) => sum + item.unitPriceBdt * item.quantity, 0);
}
