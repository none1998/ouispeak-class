using System.Security.Claims;
using Lingono.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingono.Api.Controllers;

/// <summary>
/// "ჩემი პროგრესი" (progress.html): study days for the 🔥 streak + numbers for the badges.
/// Private: each student only sees his own progress. Table: content."StudentActivity" (sql/16_progress.sql).
/// It also reads what already exists: HomeworkSubmissions, JournalPages, VocabGameWins.
/// </summary>
[ApiController]
[Authorize]
public class ProgressController(AppDbContext db) : ControllerBase
{
    private static readonly HashSet<string> Kinds = new(StringComparer.Ordinal)
    {
        "card", "sentences", "game", "game_win", "game_perfect", "exercise", "delf",
        "journal", "robot", "recording", "night", "early"
    };

    public record TrackItem(string Kind, int? N);
    public record TrackDto(string? Date, List<TrackItem>? Items);
    public record DayRow(DateOnly Day, int N);
    public record KindRow(string Kind, int N);
    public record StudentRow(string Id);

    private async Task<string?> StudentId()
    {
        var authId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(authId)) return null;
        return (await db.Database.SqlQuery<StudentRow>($"""
            SELECT id::text AS "Id" FROM public."Students" WHERE auth_id::text = {authId} LIMIT 1
            """).ToListAsync()).FirstOrDefault()?.Id;
    }

    /// <summary>The pages send small "the student did X today" messages here.</summary>
    [HttpPost("api/progress/track")]
    public async Task<IActionResult> Track(TrackDto dto)
    {
        var id = await StudentId();
        if (id == null) return NotFound();
        // the student's local date, but never more than 1 day away from the server's date
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var day = DateOnly.TryParseExact(dto.Date ?? "", "yyyy-MM-dd", out var d) ? d : today;
        if (day < today.AddDays(-1) || day > today.AddDays(1)) day = today;

        foreach (var item in (dto.Items ?? []).Take(20))
        {
            if (item.Kind == null || !Kinds.Contains(item.Kind)) continue;
            var n = Math.Clamp(item.N ?? 1, 1, 50);
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO content."StudentActivity" ("StudentId", "Day", "Kind", "N", "UpdatedAt")
                VALUES ({id}, {day}, {item.Kind}, {n}, now())
                ON CONFLICT ("StudentId", "Day", "Kind")
                DO UPDATE SET "N" = LEAST(content."StudentActivity"."N" + EXCLUDED."N", 100000), "UpdatedAt" = now()
                """);
        }
        return NoContent();
    }

    /// <summary>Everything progress.html needs: study days + totals for the badges.</summary>
    [HttpGet("api/progress")]
    public async Task<IActionResult> Get()
    {
        var id = await StudentId();
        if (id == null) return NotFound("Student not found.");

        // a "study day" = any activity, a journal page written or homework sent that day
        var days = await db.Database.SqlQuery<DayRow>($"""
            SELECT d AS "Day", sum(n)::int AS "N" FROM (
                SELECT "Day" AS d, "N" AS n FROM content."StudentActivity"
                    WHERE "StudentId" = {id} AND "Day" > current_date - 400
                UNION ALL
                SELECT ("UpdatedAt" AT TIME ZONE 'Asia/Tbilisi')::date, 1 FROM content."JournalPages"
                    WHERE "StudentId" = {id} AND "UpdatedAt" > now() - interval '400 days'
                UNION ALL
                SELECT ("LastSentAt" AT TIME ZONE 'Asia/Tbilisi')::date, 1 FROM content."HomeworkSubmissions"
                    WHERE "StudentId" = {id} AND "LastSentAt" > now() - interval '400 days'
            ) x GROUP BY d ORDER BY d
            """).ToListAsync();

        var totals = await db.Database.SqlQuery<KindRow>($"""
            SELECT "Kind", sum("N")::int AS "N" FROM content."StudentActivity"
            WHERE "StudentId" = {id} GROUP BY "Kind"
            """).ToListAsync();

        var homework = await db.Database.SqlQuery<int>($"""
            SELECT count(*)::int AS "Value" FROM content."HomeworkSubmissions" WHERE "StudentId" = {id}
            """).SingleAsync();
        var journal = await db.Database.SqlQuery<int>($"""
            SELECT count(*)::int AS "Value" FROM content."JournalPages" WHERE "StudentId" = {id}
            """).SingleAsync();
        var expertWeeks = await db.Database.SqlQuery<int>($"""
            SELECT count(*)::int AS "Value" FROM content."VocabGameWins" WHERE "StudentId" = {id}
            """).SingleAsync();

        var counts = totals.ToDictionary(t => t.Kind, t => t.N);
        counts["homework"] = homework;
        counts["journal_pages"] = journal;
        counts["expert_weeks"] = expertWeeks;

        return Ok(new
        {
            Days = days.Select(x => new { Day = x.Day.ToString("yyyy-MM-dd"), x.N }),
            Counts = counts
        });
    }
}
