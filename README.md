# Brew & Book

Coffee shop booking platform MVP for Bangladesh (floor map, booking, pre-order, payments, QR token).

## Prerequisites

- Node.js 20+ (tested with Node 24)
- Docker (for local PostgreSQL)
- npm

## Setup

1. Copy env file:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL:
   ```bash
   docker compose up -d
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Emit Prisma contract and initialize DB:
   ```bash
   npx prisma contract emit
   npx prisma db init
   ```
5. Run dev server:
   ```bash
   npm run dev
   ```

## Key folders

- `src/app` - Next.js App Router
- `src/prisma/contract.prisma` - Prisma ORM contract (data model)
- `src/prisma/db.ts` - database client
- `docker-compose.yml` - local PostgreSQL

## Day 5 features

- `/order` — walk-in table-side ordering. No booking/slot required: choose table + guests, add items, get an unguessable token and QR. Pay at the shop or online.
- `/account` — phone OTP sign-in, booking/order history, and loyalty balance.
- Admin **Live Orders** tab — NEW → PREPARING → READY → SERVED workflow for both booking pre-orders and walk-in orders.
- Admin **Coupons & Loyalty** tab — create fixed/percentage coupons with minimum spend, usage cap, expiry, and active toggle.
- Loyalty: 1 point per BDT 100 spent, credited when an order is marked served. Redeem 1 point = BDT 1 off, capped at 20% of subtotal. Spent points and coupon uses are restored if an order is cancelled.

## Deploy migrations

For a database created before Day 5, apply these in order:

```bash
psql "$DATABASE_URL" -f docs/migrations/2026-11-28-booking-unique-indexes.sql
psql "$DATABASE_URL" -f docs/migrations/2026-11-28-day4-notifications.sql
psql "$DATABASE_URL" -f docs/migrations/2026-12-01-day5-features.sql
```

Set `CUSTOMER_SESSION_SECRET` alongside `ADMIN_SESSION_SECRET` in production. Schedule `GET /api/jobs/release-holds` every 5 minutes and `GET /api/jobs/send-reminders` every 15 minutes with `Authorization: Bearer $CRON_SECRET`.

## Notes

- This project was initialized with Prisma 8 ORM (contract-based). Use `npm run contract:emit` after schema changes.
- Payment/SMS credentials in `.env` are placeholders; configure SSLCommerz sandbox and a Bangladesh SMS provider before enabling live flows.
- MVP plan reference: `../Coffee_Shop_Website_5Day_Plan.pdf`
