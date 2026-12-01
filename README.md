# Brew & Book

Coffee shop booking and table-side ordering MVP for Bangladesh.

**Project Status:** Feature-complete MVP; local development complete.

**Development Environment:** Next.js custom server, Socket.IO, and PostgreSQL via Docker (host port `5433`).

**Production Status:** Not deployed. Render + Neon deployment preparation is in progress; there is no live URL yet.

**Last Updated:** 2026-12-01

---

## Production readiness

This repository is **not production-deployed**. The app currently runs locally against Docker PostgreSQL. The target deployment is **Render Web Service + Neon PostgreSQL** (Singapore region), using Render's free demo plan first.

Before launch:

- Create the Neon database, run `prisma db init`, and apply the booking unique indexes.
- Set all production environment variables and a public HTTPS `NEXT_PUBLIC_APP_URL`.
- Configure SSLCommerz sandbox credentials and public callback/IPN URLs first. Do not enable live payments without approval.
- Whitelist the deployment server IP with the SMS provider.
- Schedule `release-holds` and `send-reminders` with an external scheduler.
- Treat Render's free filesystem as ephemeral: uploads are disabled in production by default.
- Replace in-memory OTP rate limiting with shared storage before running multiple instances.
- Rotate any secrets shared during development.
- Complete the manual browser QA checklist below.

### Render free plan constraints

- The service spins down after 15 minutes without traffic and takes about a minute to wake.
- There is no persistent disk. Files written to `public/uploads` are lost on restart or redeploy.
- Outbound SMTP is blocked on ports `25`, `465`, and `587`. Nodemailer/Gmail SMTP will not work on the free plan. Use a paid instance or an HTTP email API.
- Render free web services do not include cron jobs. Use an external scheduler.
- Free instances are not suitable for a real customer-facing production launch.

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

- `/account` with phone + password sign-in.
- First visit and forgotten passwords use a phone OTP; the customer then sets a password.
- Passwords are stored as salted scrypt hashes, never in plain text.
- The customer session is a browser-session cookie: closing the browser signs you out, and the next visit uses the saved password (no OTP).
- Booking and order history with a professional profile summary.
- Remove an item from your own history (soft hide). The record stays in the database for staff, refunds, and accounting, and admins see a “Hidden by customer” marker.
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
- Bookings or orders hidden by a customer remain visible to staff with a “Hidden by customer” marker.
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
| `DATABASE_URL` | PostgreSQL connection string. Local Docker uses port `5433`. On Neon, use the pooled URL at runtime and the direct URL for schema init. |
| `NEXT_PUBLIC_APP_URL` | Public app URL used in SMS links, emails, and payment redirects. Must be HTTPS in production. |
| `OTP_SECRET` | Signs OTP verification payloads. |
| `TOKEN_SECRET` | Signs booking/QR payloads. |
| `ADMIN_SESSION_SECRET` | Signs the admin session cookie. |
| `CUSTOMER_SESSION_SECRET` | Signs the customer session cookie. |
| `CRON_SECRET` | Bearer token for scheduled job endpoints. |
| `ADMIN_EMAIL` | Admin login email. |
| `ADMIN_PASSWORD` | Admin login password. Never use the placeholder in production. |
| `PG_POOL_MAX` | Optional. PostgreSQL pool size per process. Defaults to `10`; keep low on Neon free. |
| `ENABLE_LOCAL_UPLOADS` | Optional. Production defaults to `false`. Set `true` only with a persistent disk mounted at `public/uploads`. |
| `ALLOW_DESTRUCTIVE_SEED` | Optional. The seed deletes all business data. Production refuses to run unless explicitly set to `true` on an empty database. |

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Notifications

| Variable | Purpose |
| --- | --- |
| `SMS_PROVIDER` | SMS provider name: `alpha`, `smsbd`, `bulksmsbd`, or `mimsms`. |
| `SMS_API_KEY` | SMS provider API key. |
| `SMS_SENDER_ID` | Approved sender ID. |
| `SMS_API_URL` | Provider API URL. |
| `ALPHA_SMS_API` | Optional alias for the Alpha SMS API key. |
| `SMSBD_API_KEY` / `SMSBD_SENDER_ID` / `SMSBD_API_URL` | Optional provider-specific aliases. |
| `BULKSMSBD_API_KEY` / `BULKSMSBD_SENDER_ID` / `BULKSMSBD_API_URL` | Optional provider-specific aliases. |
| `SMS_USERNAME` | Optional username for the MiMSMS provider. |
| `SMTP_HOST` | SMTP server host. SMTP is used only when `BREVO_API_KEY` is not set. |
| `SMTP_PORT` | SMTP port. Defaults to `587`; port `465` uses TLS. |
| `SMTP_USER` | SMTP username. |
| `SMTP_PASS` | SMTP password or app password. |
| `SMTP_FROM` | Optional From address. Defaults to `SMTP_USER`. |
| `BREVO_API_KEY` | Brevo API key. When set, email is sent over the HTTPS API instead of SMTP, so it works on the Render free plan. |
| `EMAIL_FROM` | Optional From address for the Brevo API. A verified Brevo sender email. Falls back to `BREVO_SENDER_EMAIL`, `SMTP_FROM`, then `SMTP_USER`. |
| `EMAIL_SENDER_NAME` | Optional display name for the Brevo sender. Defaults to `Brew & Book`. |

> Render free web services block outbound SMTP on ports `25`, `465`, and `587`. To send email on the free plan, configure `BREVO_API_KEY` and a verified Brevo sender email (or upgrade to a paid Render instance).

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

A fresh database created with `npm run db:init` follows the current Prisma contract, **but the contract does not declare the partial unique indexes that prevent double booking**. Apply them separately:

```bash
# 1. Create the schema from the Prisma contract (additive, no drops)
npm run db:init

# 2. Create the booking uniqueness indexes
npm run db:indexes
```

For an **existing database**, apply these migrations in order:

```bash
psql "$DATABASE_URL" -f docs/migrations/2026-11-28-booking-unique-indexes.sql
psql "$DATABASE_URL" -f docs/migrations/2026-11-28-day4-notifications.sql
psql "$DATABASE_URL" -f docs/migrations/2026-12-01-day5-features.sql
```

`npm run db:indexes` is a `pg`-based alternative to `psql` for the booking indexes. It checks for duplicate active bookings and serials before creating the indexes, and it is safe to run repeatedly.

> **Seed warning:** `npm run db:seed` deletes bookings, orders, payments, users, and menu data before inserting demo data. Run it only once on an empty database. Production refuses to run it unless `ALLOW_DESTRUCTIVE_SEED=true` is set explicitly.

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
| `npm run db:indexes` | Apply the booking unique indexes (checks duplicates first). |
| `npm run db:seed` | Destructive demo seed for menu, tables, and time slots. Empty database only. |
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
| `/account` | Customer sign-in (phone + password, OTP for first visit/reset), loyalty, booking/order history. |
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
- `/api/customer/*` — protected customer account/history/password.
- `/api/jobs/release-holds` — release expired booking holds.
- `/api/jobs/send-reminders` — send upcoming booking reminders.
- `/api/health` — database-aware health check for Render and uptime monitors.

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

Render free web services do not include cron jobs. Use an external scheduler such as cron-job.org, or a Render Cron Job on a paid plan. Keep `CRON_SECRET` server-side only.

Both jobs are safe to retry: expired holds are locked with `FOR UPDATE`, and reminders atomically claim `reminderSentAt` before sending.

---

## Deploy to Render + Neon (free demo)

This is the planned deployment path. It has **not** been executed yet; do not treat these steps as a completed deployment.

### 1. Create the Neon database

1. Create a Neon project in the **Singapore** region.
2. Copy both connection strings:
   - **Pooled** URL (host contains `-pooler`) for the Render runtime.
   - **Direct** URL (no `-pooler`) for `prisma db init`.
3. Keep both out of Git and out of chat. Add the pooled URL to Render's environment variables and use the direct URL locally only while initializing the schema.

### 2. Initialize the schema

Run locally against the direct Neon URL. Set it only in the current terminal; do not commit it:

```bash
# Bash
export DATABASE_URL="<neon-direct-url>"
```

```powershell
# PowerShell
$env:DATABASE_URL="<neon-direct-url>"
```

Then run:

```bash
npx prisma db init --dry-run
npx prisma db init
npm run db:indexes
npm run db:seed   # empty database only, once
```

Close the terminal afterwards to drop the temporary variable. The seed refuses to run when `NODE_ENV=production` unless `ALLOW_DESTRUCTIVE_SEED=true` is set for that single empty-database run.

Verify the tables and both booking indexes before deploying. Do not run `db:seed` again.

### 3. Create the Render Web Service

1. New **Web Service** connected to the GitHub repository.
2. Region: **Singapore**. Plan: **Free** for the demo.
3. Runtime: Node. Pin Node 22 with the `NODE_VERSION` environment variable if Render does not pick it from `package.json`.
4. Build command: `npm ci --include=dev && npm run build`
5. Start command: `npm run start`
6. Health check path: `/api/health`

### 4. Environment variables

Set the variables from `.env.example` in the Render dashboard. At minimum:

- `DATABASE_URL` — Neon pooled URL with `sslmode=require`
- `NEXT_PUBLIC_APP_URL` — the public `https://...onrender.com` URL
- `OTP_SECRET`, `TOKEN_SECRET`, `ADMIN_SESSION_SECRET`, `CUSTOMER_SESSION_SECRET`, `CRON_SECRET`
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`
- `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE=false`
- `SMS_PROVIDER` and the matching SMS credentials
- `ENABLE_LOCAL_UPLOADS=false` on the free plan

Do not put secrets in `NEXT_PUBLIC_*` variables.

### 5. Free-plan limitations to accept

- Cold start after 15 minutes idle.
- Uploaded images are not durable; production uploads are disabled unless a disk is available.
- SMTP email is blocked; SMS and in-app flows still work.
- No Render cron; configure an external scheduler.
- Single instance only; in-memory OTP rate limits reset on restart.

### 6. Verify after deploy

- `/api/health` returns `200` with `db: "up"`.
- Home, menu, booking, walk-in order, and admin login load over HTTPS.
- Socket.IO table updates work in two browser tabs.
- A sandbox booking and a walk-in order complete.
- SSLCommerz sandbox success/fail/cancel callbacks return to the correct page.
- Cron endpoints return `401` without the bearer token and `200` with it.

The live URL will be added here only after these checks pass.

---

## QA and verification

A locally running server is not the same as completed browser QA. The current verification status is split below.

### Automated and local checks

- `npm run lint` — **0 errors** (8 pre-existing `<img>` warnings).
- `npm run build` — **pass**.
- `npm run db:indexes` — **pass**; `booking_active_slot_uniq` and `booking_serial_per_day_uniq` verified locally.
- Production-mode `/api/health` — **HTTP 200** with `{"ok":true,"db":"up"}`.
- Destructive seed guard — production run refused before touching data, as intended.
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
- Customer sign-in (password + OTP first visit/reset), history, and “Remove from history” on `/account`.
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

1. Create the Neon project in Singapore and initialize it with `npm run db:init`.
2. Run `npm run db:indexes` and verify both booking indexes exist.
3. Seed once on the empty database, then never run the destructive seed again.
4. Set every required environment variable in Render.
5. Set `NEXT_PUBLIC_APP_URL` to the public HTTPS URL.
6. Configure SSLCommerz **sandbox** credentials and callback URLs.
7. Configure the Bangladesh SMS provider and whitelist the deployment server IP.
8. Keep `ENABLE_LOCAL_UPLOADS=false` on the free plan, or attach a persistent disk first.
9. Schedule `release-holds` every 5 minutes and `send-reminders` every 15 minutes externally.
10. Rotate any secrets that were shared during development.
11. Verify `/api/health` and run the manual browser QA checklist below.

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
- [ ] Customer sign-in (password + OTP first visit/reset), history, and “Remove from history” on `/account`.
- [ ] Confirmation and reminder SMS/email.
- [ ] Mobile layout for booking, cart, and walk-in ordering.

---

## Known limitations

- OTP and customer-password rate limiting are in-memory and reset when the server restarts.
- Render's free filesystem is ephemeral. Production uploads are disabled unless `ENABLE_LOCAL_UPLOADS=true` and a persistent disk is mounted at `public/uploads`.
- Render free web services spin down after 15 minutes and have no cron jobs; use an external scheduler.
- Render free web services block outbound SMTP on ports `25`, `465`, and `587`. Configure `BREVO_API_KEY` to send email over HTTPS, or upgrade to a paid instance.
- OTP verification can be reused within its 15-minute validity window.
- Cancellation/rescheduling trusts the booking token plus matching phone number.
- `contract.prisma` enum types and SQL text columns have minor schema drift. It does not cause a runtime failure today, but should be cleaned up in a future migration.
- The booking unique indexes are not declared in the Prisma contract and must be applied with `npm run db:indexes`.
- The project currently runs against the `DATABASE_URL` in `.env`. Point it at a local PostgreSQL for isolated development; never run the destructive seed against the production Neon database.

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
