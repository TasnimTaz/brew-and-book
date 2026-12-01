-- Day 5: walk-in orders, customer accounts, loyalty points, and coupons

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'OrderKind') THEN
    CREATE TYPE "OrderKind" AS ENUM ('BOOKING', 'WALKIN');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'OrderStatus') THEN
    CREATE TYPE "OrderStatus" AS ENUM ('NEW', 'PREPARING', 'READY', 'SERVED', 'CANCELLED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CouponType') THEN
    CREATE TYPE "CouponType" AS ENUM ('PERCENT', 'FIXED');
  END IF;
END $$;

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "loyaltyPoints" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Order"
  ALTER COLUMN "bookingId" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "token" TEXT,
  ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'BOOKING',
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'NEW',
  ADD COLUMN IF NOT EXISTS "tableId" INTEGER REFERENCES "Table"("id"),
  ADD COLUMN IF NOT EXISTS "guests" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "customerName" TEXT,
  ADD COLUMN IF NOT EXISTS "customerPhone" TEXT,
  ADD COLUMN IF NOT EXISTS "customerEmail" TEXT,
  ADD COLUMN IF NOT EXISTS "note" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT NOT NULL DEFAULT 'PAY_AT_SHOP',
  ADD COLUMN IF NOT EXISTS "couponCode" TEXT,
  ADD COLUMN IF NOT EXISTS "subtotalBdt" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "discountBdt" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "loyaltySpent" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "loyaltyEarned" INTEGER NOT NULL DEFAULT 0;

-- Backfill existing booking orders before making token required.
UPDATE "Order" o
SET "token" = b.token,
    "tableId" = b."tableId",
    "guests" = b.guests,
    "customerName" = u.name,
    "customerPhone" = u.phone,
    "customerEmail" = u.email,
    "subtotalBdt" = o."totalBdt",
    "discountBdt" = 0
FROM "Booking" b
JOIN "User" u ON u.id = b."userId"
WHERE o."bookingId" = b.id AND o."token" IS NULL;

UPDATE "Order" SET "token" = 'BB-ORD-' || id || '-' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 8)) WHERE "token" IS NULL;
UPDATE "Order" SET "subtotalBdt" = "totalBdt" WHERE "subtotalBdt" = 0;

ALTER TABLE "Order" ALTER COLUMN "token" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS order_token_idx ON "Order" ("token");
CREATE INDEX IF NOT EXISTS order_customer_phone_idx ON "Order" ("customerPhone");
CREATE INDEX IF NOT EXISTS order_kind_status_idx ON "Order" ("kind", "status");

ALTER TABLE "Payment"
  ALTER COLUMN "bookingId" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "orderId" INTEGER REFERENCES "Order"("id");

CREATE INDEX IF NOT EXISTS payment_order_idx ON "Payment" ("orderId");

CREATE TABLE IF NOT EXISTS "Coupon" (
  "id" SERIAL PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "type" TEXT NOT NULL DEFAULT 'FIXED',
  "value" INTEGER NOT NULL,
  "minSpendBdt" INTEGER NOT NULL DEFAULT 0,
  "maxUses" INTEGER,
  "usedCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3),
  "active" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT NOW()
);
