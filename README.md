# Brew & Book

Coffee shop booking and table-side ordering MVP for Bangladesh.

**Project Status:** Feature-complete MVP; currently running locally.

**Development Environment:** Next.js custom server, Socket.IO, and PostgreSQL via Docker (host port `5433`).

**Production Status:** Not yet deployed. Production database, hosting, SSLCommerz live configuration, SMS IP whitelist, cron jobs, and final browser QA are pending.

**Last Updated:** 2026-12-01

---

## Production readiness

This repository is **not production-deployed**. The app currently runs locally against Docker PostgreSQL. Before launch:

- Create the production database and apply the migrations.
- Set all production environment variables and a public HTTPS `NEXT_PUBLIC_APP_URL`.
- Configure SSLCommerz live/sandbox credentials and public callback/IPN URLs.
- Whitelist the deployment server IP with the SMS provider.
- Schedule `release-holds` and `send-reminders`.
- Replace in-memory OTP rate limiting and local uploads with durable services.
- Rotate any secrets shared during development.
- Complete the manual browser QA checklist below.

---

## What is included

### Booking

- Date, time-slot, and table selection with live availability.
- Bangladesh time (UTC+6) based slot handling.
- Started time slots are disabled; the first future slot is selected automatically.
- Double-booking protection with PostgreSQL advisory locks and a unique active-booking index.
- Phone OTP verification before confirming a booking.
- Unique booking token and QR code for check-in.
- Booking lookup, cancellation, and rescheduling.
- Cancellation/reschedule allowed up to 2 hours before the slot.
- Pre-order menu items with server-side price calculation.
- Pay at shop or online payment through SSLCommerz sandbox/live.
- Online booking hold for 10 minutes; payment confirms the booking.
- SMS/email confirmation and reminder notifications.
- Fully discounted bookings skip the payment gateway and are marked paid.

### Walk-in ordering

- `/order` for table-side ordering without a booking or time slot.
- Table code and guest count selection.
- Unique walk-in token and QR code.
- Pay at shop or online payment.
- Kitchen order workflow: `NEW → PREPARING → READY → SERVED`.
- Fully discounted walk-in orders skip the gateway.

### Customer account

- `/account` with phone OTP sign-in.
- Booking and order history.
- Loyalty point balance.
- Signed customer session cookie.

### Loyalty and coupons

- Earn 1 point per BDT 100 spent.
- 1 point = BDT 1 discount.
- Maximum redemption: 20% of the order subtotal.
- Points are credited once when an order is served or its booking is completed.
- Coupons support fixed and percentage discounts.
- Coupon rules: minimum spend, maximum uses, expiry date, and active/inactive state.
- Coupon usage and redeemed points are restored when an order or booking is cancelled.

### Admin

- Signed admin session with protected admin APIs.
- Booking management: check-in/complete, no-show, cancel, delete, search, and a “needs refund” filter.
- Live Orders: update kitchen status for booking pre-orders and walk-in orders.
- Coupons & Loyalty management.
- Deposit amount setting.
- Payment/refund visibility for paid online bookings.
- Admin login page no longer displays configured credentials.

### Realtime and operations

- Socket.IO based live table availability updates.
- Expired booking holds are released automatically.
- Scheduled reminder endpoint for upcoming bookings.
- Booking/payment cancellation cascade:
  - Cancels unfinished kitchen orders.
  - Restores loyalty points.
  - Restores coupon usage.

---

## Tech stack

- **Next.js 16.4.6** App Router + TypeScript
- **React 19**
- **Tailwind CSS 4**
- **Prisma ORM 8 RC** (`@prisma/orm-postgres` 8.0.0-rc.25) with `pg`
- **Prisma Client** 7.10.1
- **PostgreSQL 16** (Docker host port `5433`)
- **Socket.IO** with a custom Next.js server (`server.cjs`)
- **SSLCommerz** for online payments
- **Nodemailer** for email notifications
- Bangladesh SMS provider integration

> Use `npm run dev`, not `next dev`, because the app needs the custom Socket.IO server.

---

## Prerequisites

- Node.js 20+ (tested with Node 24)
- Docker
- npm
- PostgreSQL client `psql` only if you need to apply SQL migrations manually

---

## Quick start

1. Create the environment file:

   ```bash
   cp .env.example .env
   ```

2. Fill in the required secrets in `.env`. Never commit `.env`.

3. Start PostgreSQL:

   ```bash
   docker compose up -d
   ```

4. Install dependencies:

   ```bash
   npm install
   ```

5. Emit the Prisma contract and initialize the database:

   ```bash
   npm run contract:emit
   npm run db:init
   ```

6. Seed menu, tables, and time slots:

   ```bash
   npm run db:seed
   ```

7. Start the app:

   ```bash
   npm run dev
   ```

8. Open:

   - App: `http://localhost:3000`
   - Admin: `http://localhost:3000/admin`
   - Walk-in ordering: `http://localhost:3000/order`
   - Customer account: `http://localhost:3000/account`

---

## Environment variables

Use `.env.example` as the source of truth.

### Required

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string. Local Docker uses port `5433`. |
| `NEXT_PUBLIC_APP_URL` | Public app URL used in SMS links and payment redirects. |
| `OTP_SECRET` | Signs OTP verification payloads. |
| `TOKEN_SECRET` | Signs booking/QR payloads. |
| `ADMIN_SESSION_SECRET` | Signs the admin session cookie. |
| `CUSTOMER_SESSION_SECRET` | Signs the customer session cookie. |
| `CRON_SECRET` | Bearer token for scheduled job endpoints. |
| `ADMIN_EMAIL` | Admin login email. |
| `ADMIN_PASSWORD` | Admin login password. Never use the placeholder in production. |

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Notifications

| Variable | Purpose |
| --- | --- |
| `SMS_PROVIDER` | SMS provider name. |
| `SMS_API_KEY` | SMS provider API key. |
| `SMS_SENDER_ID` | Approved sender ID. |
| `SMS_API_URL` | Provider API URL. |
| `SMTP_HOST` | SMTP server host. Email is disabled unless host, user, and password are set. |
| `SMTP_PORT` | SMTP port. Defaults to `587`; port `465` uses TLS. |
| `SMTP_USER` | SMTP username. |
| `SMTP_PASS` | SMTP password or app password. |
| `SMTP_FROM` | Optional From address. Defaults to `SMTP_USER`. |

### Payments

| Variable | Purpose |
| --- | --- |
| `SSLCOMMERZ_STORE_ID` | SSLCommerz store ID. |
| `SSLCOMMERZ_STORE_PASSWORD` | SSLCommerz store password. |
| `SSLCOMMERZ_IS_LIVE` | `false` for sandbox, `true` for live. |
| `BOOKING_DEPOSIT_BDT` | Fallback online booking deposit when no deposit is set in admin settings. |

> Leave SSLCommerz credentials blank to hide the online payment option.
> SSLCommerz IPN requires a publicly reachable URL. While running locally, use a tunnel such as ngrok.

---

## Database migrations

A fresh database created with `npm run db:init` already follows the current Prisma contract.

For an **existing database**, apply these migrations in order:

```bash
psql "$DATABASE_URL" -f docs/migrations/2026-11-28-booking-unique-indexes.sql
psql "$DATABASE_URL" -f docs/migrations/2026-11-28-day4-notifications.sql
psql "$DATABASE_URL" -f docs/migrations/2026-12-01-day5-features.sql
```

The booking unique indexes migration must be applied before relying on double-booking protection in production.

---

## Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the custom Next.js + Socket.IO server. |
| `npm run build` | Production build and TypeScript check. |
| `npm run start` | Start the production server. |
| `npm run lint` | Run ESLint. |
| `npm run contract:emit` | Emit the Prisma contract. |
| `npm run db:init` | Initialize the database from the contract. |
| `npm run db:seed` | Seed menu, tables, and time slots. |
| `npm run dev:next` | Plain Next.js dev server. Does not include Socket.IO; not recommended for this project. |

> **Windows note:** `npm run start` uses a POSIX-style `NODE_ENV=production` prefix. If it fails in PowerShell or CMD, start the production server directly:

```powershell
# PowerShell
$env:NODE_ENV="production"; node server.cjs
```

```cmd
:: CMD
set NODE_ENV=production && node server.cjs
```

For a permanent cross-platform setup, add `cross-env` to the `start` script.

---

## Main pages and APIs

### Pages

| Route | Purpose |
| --- | --- |
| `/` | Landing page and menu. |
| `/book` | Booking flow: date, slot, table, pre-order, OTP, payment. |
| `/booking/[token]` | Booking details, QR, payment status, cancel/reschedule. |
| `/booking/lookup` | Find a booking by token/phone. |
| `/order` | Walk-in table-side ordering. |
| `/order/[token]` | Walk-in order status and QR. |
| `/account` | Customer OTP login, loyalty, booking/order history. |
| `/admin/login` | Admin login. |
| `/admin` | Admin bookings, live orders, coupons, and settings. |

### Important API groups

- `/api/bookings` — create booking, lookup, cancel, reschedule.
- `/api/walkin` — create walk-in order.
- `/api/orders/[token]` — public order status.
- `/api/menu`, `/api/slots`, `/api/tables` — public catalog and availability.
- `/api/otp/send`, `/api/otp/verify` — phone verification.
- `/api/payments/*` — SSLCommerz initialization and callbacks.
- `/api/admin/*` — protected admin operations.
- `/api/customer/*` — protected customer account/history.
- `/api/jobs/release-holds` — release expired booking holds.
- `/api/jobs/send-reminders` — send upcoming booking reminders.

---

## Scheduled jobs

Both endpoints accept `GET` and `POST`. Protect them with:

```http
Authorization: Bearer $CRON_SECRET
```

Example:

```bash
curl -X GET "https://your-domain.example/api/jobs/release-holds" \
  -H "Authorization: Bearer $CRON_SECRET"
```

Recommended schedules:

| Endpoint | Interval |
| --- | --- |
| `GET /api/jobs/release-holds` | Every 5 minutes |
| `GET /api/jobs/send-reminders` | Every 15 minutes |

---

## QA and verification

A locally running server is not the same as completed browser QA. The current verification status is split below.

### Automated and local checks

- `npm run lint` — **0 errors** (8 pre-existing `<img>` warnings).
- `npm run build` — **pass**.
- Runtime smoke test — menu, slots, tables, payment config, auth guards, coupon validation, and all main pages return expected responses.
- Backend regression test — admin booking actions, loyalty idempotency, cancellation cascade, expired holds, zero-total bookings, and admin totals.
- Payment settlement regression test — booking/order payment linking, booking-token redirect, idempotent settlement, and late-payment refund flags.
- QA test rows are cleaned up after tests.

### Manual verification completed

- Booking creation and online payment status were verified with a real booking flow.
- Real OTP SMS, email delivery, and SSLCommerz sandbox were verified separately.

### Manual browser QA pending

- Walk-in order with SSLCommerz sandbox payment.
- Admin Live Orders: `NEW → PREPARING → READY → SERVED`.
- Customer OTP login and history on `/account`.
- Coupon + loyalty combined checkout.
- Full confirmation/reminder notification flow in a browser session.
- Mobile layout for booking, cart, and walk-in ordering.

### Recent bug fixes

- Admin booking complete/no-show/cancel no longer fails with a PostgreSQL enum cast error.
- Loyalty points are no longer credited twice for the same order.
- Online booking payments are linked to both the booking and its pre-order.
- Paid pre-orders move to the kitchen queue and show the correct payment status in admin.
- Cancelling a booking or expiring a hold now cancels unfinished orders and restores coupons/points.
- Late payments for cancelled orders are flagged for refund.
- Fully discounted bookings display the actual BDT 0 amount.
- Admin booking totals show the discounted order total.
- Rescheduling regenerates the QR payload for the new date/slot.
- Started slots are disabled and can no longer be submitted from the booking page.
- The admin login page no longer exposes configured credentials.
- Unavailable tables can no longer be selected for checkout.

---

## Deployment checklist

Before deploying to a real server:

1. Create the production database.
2. Apply the three SQL migrations if the database is not brand new.
3. Set every required environment variable.
4. Set `NEXT_PUBLIC_APP_URL` to the public HTTPS URL.
5. Configure SSLCommerz sandbox/live credentials and callback URLs.
6. Configure SMTP and the Bangladesh SMS provider.
7. Whitelist the deployment server IP with the SMS provider.
8. Schedule `release-holds` every 5 minutes and `send-reminders` every 15 minutes.
9. Rotate any secrets that were shared during development.
10. Run the manual browser QA checklist below.

### Manual QA checklist

- [ ] Booking a future slot with Pay at Shop.
- [ ] Booking with online SSLCommerz sandbox payment.
- [ ] Walk-in order with Pay at Shop.
- [ ] Walk-in order with SSLCommerz sandbox payment.
- [ ] Admin Live Orders: `NEW → PREPARING → READY → SERVED`.
- [ ] Loyalty points credited once after service/completion.
- [ ] Coupon + loyalty checkout.
- [ ] Cancel booking and verify order/coupon/points rollback.
- [ ] Expired hold cleanup via the job endpoint.
- [ ] Customer OTP login and history on `/account`.
- [ ] Confirmation and reminder SMS/email.
- [ ] Mobile layout for booking, cart, and walk-in ordering.

---

## Known limitations

- OTP rate limiting is in-memory and resets when the server restarts.
- Uploaded images in `public/uploads` are not durable on serverless platforms.
- OTP verification can be reused within its 15-minute validity window.
- Cancellation/rescheduling trusts the booking token plus matching phone number.
- `contract.prisma` enum types and SQL text columns have minor schema drift. It does not cause a runtime failure today, but should be cleaned up in a future migration.
- The project currently runs against the local Docker database; no production deployment database has been configured yet.

---

## Project structure

```text
src/
  app/
    admin/                 Admin dashboard and login
    api/                   Route Handlers
    account/               Customer account
    book/                  Booking page
    booking/               Booking details and lookup
    order/                 Walk-in ordering
  components/              Shared UI components
  lib/
    booking/               Booking helpers, cancellation cascade, notifications
    coupons.ts             Coupon validation and consumption
    loyalty.ts             Loyalty earn/redeem/refund
    payments.ts            SSLCommerz payment settlement
    customer-auth.ts       Customer session helpers
    admin-auth.ts          Admin session helpers
  prisma/
    contract.prisma        Prisma contract / data model
    seed.ts                Database seed
docs/
  migrations/              SQL migrations for existing databases
server.cjs                 Custom Next.js + Socket.IO server
docker-compose.yml         Local PostgreSQL
```

---

## Notes

- This project uses Prisma's contract-based flow (`@prisma/orm-postgres` 8 RC + `@prisma/client` 7.10.1). Run `npm run contract:emit` after schema changes.
- `.env` is gitignored. Do not commit real database URLs, API keys, SMTP passwords, or session secrets.
- Internal planning reference: `../Coffee_Shop_Website_5Day_Plan.pdf` (outside this repository; not required to run the app).
