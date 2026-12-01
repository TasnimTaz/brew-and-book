-- Day 4: confirmation/reminder tracking
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "confirmationSentAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "reminderSentAt" TIMESTAMP(3);

-- Optional index for reminder job
CREATE INDEX IF NOT EXISTS booking_reminder_due_idx
  ON "Booking" ("status", "reminderSentAt", "date", "slotId");
