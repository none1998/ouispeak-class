-- დავალებები page: the student's weekly AI advice (one per student and week).
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS content."HomeworkCoach" (
    "StudentId" text        NOT NULL,
    "WeekKey"   text        NOT NULL,          -- Monday of the week, e.g. 2026-12-14
    "Text"      text        NOT NULL,          -- the advice (JSON written by the page)
    "CreatedAt" timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY ("StudentId", "WeekKey")
);

-- only the C# API reads/writes it (students never touch the table directly)
ALTER TABLE content."HomeworkCoach" ENABLE ROW LEVEL SECURITY;
