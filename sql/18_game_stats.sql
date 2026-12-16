-- ============================================================
-- 18. Games statistics for the admin page (games-admin.html)
-- One row per student + game + course + week/day:
--   game 'vocab'  → the word game, item = the week
--   game 'mavie'  → Ma vie à Paris, item = the day (chapter) that was FINISHED,
--                   "Decisions" = the major choices (with consequences) of that day
-- Run once in Supabase → SQL Editor → New query → Run. Safe to run again.
-- ============================================================
CREATE TABLE IF NOT EXISTS content."GamePlays" (
    "StudentId" text        NOT NULL,
    "Game"      text        NOT NULL,
    "Course"    text        NOT NULL DEFAULT '',
    "Item"      int         NOT NULL,
    "Plays"     int         NOT NULL DEFAULT 1,
    "Wins"      int         NOT NULL DEFAULT 0,
    "Best"      int,
    "Decisions" jsonb,
    "FirstAt"   timestamptz NOT NULL DEFAULT now(),
    "LastAt"    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY ("StudentId", "Game", "Course", "Item")
);
CREATE INDEX IF NOT EXISTS "IX_GamePlays_Game" ON content."GamePlays" ("Game");

-- Only the C# API reads/writes it
ALTER TABLE content."GamePlays" ENABLE ROW LEVEL SECURITY;
