-- ============================================================
-- 16. "ჩემი პროგრესი": study days (streaks) + badges
-- One row per student + day + kind of activity, with a counter.
-- Run once in Supabase → SQL Editor. Safe to run again.
-- ============================================================
CREATE TABLE IF NOT EXISTS content."StudentActivity" (
    "StudentId" text NOT NULL,
    "Day"       date NOT NULL,                -- the student's own date
    "Kind"      text NOT NULL,                -- card, sentences, game, game_win, game_perfect, exercise, delf, journal, robot, recording, night, early
    "N"         int  NOT NULL DEFAULT 1,
    "UpdatedAt" timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY ("StudentId", "Day", "Kind")
);
CREATE INDEX IF NOT EXISTS "IX_StudentActivity_Student" ON content."StudentActivity" ("StudentId", "Day");

-- Only the C# API reads/writes it (private to each student)
ALTER TABLE content."StudentActivity" ENABLE ROW LEVEL SECURITY;
