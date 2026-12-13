-- ============================================================
-- 14. Online payments (Bank of Georgia) — monthly fee per course
-- Run once in Supabase → SQL Editor. Safe to run again.
-- ============================================================

-- Monthly price of each course (in GEL). The admin page "გადახდები" fills this.
-- "Course" must be written exactly like Students.course (e.g. "A2 - სასაუბრო კურსი").
CREATE TABLE IF NOT EXISTS content."CoursePrices" (
    "Course"       text PRIMARY KEY,
    "MonthlyPrice" numeric(8,2) NOT NULL CHECK ("MonthlyPrice" > 0),
    "UpdatedAt"    timestamptz NOT NULL DEFAULT now()
);

-- One row per payment try. Month = "YYYY-MM" (the month the student pays for).
-- Status: created (student went to the bank page) / paid / failed / refunded
-- Method: card (online, Bank of Georgia) / manual (you marked it yourself: cash, transfer…)
CREATE TABLE IF NOT EXISTS content."Payments" (
    "Id"         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "StudentId"  text NOT NULL,
    "Course"     text NOT NULL,
    "Month"      text NOT NULL CHECK ("Month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    "Amount"     numeric(8,2) NOT NULL CHECK ("Amount" >= 0),
    "Status"     text NOT NULL DEFAULT 'created' CHECK ("Status" IN ('created', 'paid', 'failed', 'refunded')),
    "Method"     text NOT NULL DEFAULT 'card' CHECK ("Method" IN ('card', 'manual')),
    "BogOrderId" text UNIQUE,
    "Note"       text,
    "CreatedAt"  timestamptz NOT NULL DEFAULT now(),
    "PaidAt"     timestamptz
);
CREATE INDEX IF NOT EXISTS "IX_Payments_Student_Month" ON content."Payments" ("StudentId", "Month");
CREATE INDEX IF NOT EXISTS "IX_Payments_Month" ON content."Payments" ("Month");

-- Only the C# API touches these tables: nobody can read them through the public Supabase key.
ALTER TABLE content."CoursePrices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE content."Payments" ENABLE ROW LEVEL SECURITY;
