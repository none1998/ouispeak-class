-- ============================================================
-- 15. Payments in EURO + personal price (discount) per student
-- Run once in Supabase → SQL Editor, AFTER 14_payments.sql. Safe to run again.
-- ============================================================

-- Which currency each payment was made in (all new payments: EUR)
ALTER TABLE content."Payments" ADD COLUMN IF NOT EXISTS "Currency" text NOT NULL DEFAULT 'EUR';

-- Personal monthly price for a student (discount). 0 = studies for FREE.
-- If a student has no row here, he pays the normal price of his course (content."CoursePrices").
CREATE TABLE IF NOT EXISTS content."StudentPrices" (
    "StudentId"    text PRIMARY KEY,
    "MonthlyPrice" numeric(8,2) NOT NULL,
    "Note"         text,
    "UpdatedAt"    timestamptz NOT NULL DEFAULT now()
);
-- allow 0 (free) — also fixes the table if an older version of this file was already run
ALTER TABLE content."StudentPrices" DROP CONSTRAINT IF EXISTS "StudentPrices_MonthlyPrice_check";
ALTER TABLE content."StudentPrices" ADD CONSTRAINT "StudentPrices_MonthlyPrice_check" CHECK ("MonthlyPrice" >= 0);
ALTER TABLE content."StudentPrices" ENABLE ROW LEVEL SECURITY;
