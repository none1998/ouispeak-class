using System.Security.Claims;
using System.Text.Json;
using Lingono.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingono.Api.Controllers;

/// <summary>
/// Games statistics.
///   POST api/games/played      ← the games call it (word game: each finished game; Ma vie à Paris: each FINISHED day)
///   GET  api/admin/games/stats ← games-admin.html (admin only)
/// Table: content."GamePlays" (sql/18_game_stats.sql).
/// </summary>
[ApiController]
public class GameStatsController(AppDbContext db, ILogger<GameStatsController> log) : ControllerBase
{
    private static readonly HashSet<string> Games = new(StringComparer.Ordinal) { "vocab", "mavie" };

    public record PlayedDto(string? Game, int Item, bool? Win, int? Score, List<string>? Decisions);
    public record StudentRow(string Id, string Course);
    public record AdminStudent(string Id, string Name, string Course, bool Active);
    public record PlayRow(string StudentId, string Game, string Course, int Item, int Plays, int Wins, int? Best, string? Decisions, DateTime FirstAt, DateTime LastAt);
    public record ExpertRow(string StudentId, string Course, int Week, int Wins);
    public record MetaRow(string StudentId, string? Mavie);

    [Authorize]
    [HttpPost("api/games/played")]
    public async Task<IActionResult> Played(PlayedDto dto)
    {
        var game = (dto.Game ?? "").Trim();
        if (!Games.Contains(game)) return BadRequest("Unknown game.");
        if (dto.Item < 1 || dto.Item > 200) return BadRequest("Bad week/day.");

        var authId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(authId)) return Unauthorized();
        var student = (await db.Database.SqlQuery<StudentRow>($"""
            SELECT id::text AS "Id", COALESCE(trim(course), '') AS "Course"
            FROM public."Students" WHERE auth_id::text = {authId} LIMIT 1
            """).ToListAsync()).FirstOrDefault();
        if (student == null) return Ok(new { Saved = false });   // teacher / test account without a student row

        var win = dto.Win == true ? 1 : 0;
        int? score = dto.Score is >= 0 and <= 100000 ? dto.Score : null;
        // only short flag names (e.g. "helped_chloe"), max 20
        string? decisions = null;
        if (dto.Decisions != null)
        {
            var clean = dto.Decisions.Where(d => !string.IsNullOrWhiteSpace(d) && d.Length <= 40 && d.All(c => char.IsLetterOrDigit(c) || c == '_'))
                                     .Distinct().Take(20).ToList();
            decisions = JsonSerializer.Serialize(clean);
        }

        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO content."GamePlays" ("StudentId", "Game", "Course", "Item", "Plays", "Wins", "Best", "Decisions", "FirstAt", "LastAt")
            VALUES ({student.Id}, {game}, {student.Course}, {dto.Item}, 1, {win}, {score}, CAST({decisions} AS jsonb), now(), now())
            ON CONFLICT ("StudentId", "Game", "Course", "Item") DO UPDATE SET
                "Plays" = content."GamePlays"."Plays" + 1,
                "Wins" = content."GamePlays"."Wins" + EXCLUDED."Wins",
                "Best" = GREATEST(content."GamePlays"."Best", EXCLUDED."Best"),
                "Decisions" = COALESCE(EXCLUDED."Decisions", content."GamePlays"."Decisions"),
                "LastAt" = now()
            """);
        return Ok(new { Saved = true });
    }

    [Authorize(Policy = "Admin")]
    [HttpGet("api/admin/games/stats")]
    public async Task<IActionResult> Stats()
    {
        var students = await db.Database.SqlQuery<AdminStudent>($"""
            SELECT id::text AS "Id",
                   trim(COALESCE("firstName", '') || ' ' || COALESCE("lastName", '')) AS "Name",
                   COALESCE(trim(course), '') AS "Course",
                   COALESCE(is_active, true) AS "Active"
            FROM public."Students"
            ORDER BY "firstName", "lastName"
            """).ToListAsync();

        var plays = await db.Database.SqlQuery<PlayRow>($"""
            SELECT "StudentId", "Game", "Course", "Item", "Plays", "Wins", "Best", "Decisions"::text AS "Decisions", "FirstAt", "LastAt"
            FROM content."GamePlays"
            """).ToListAsync();

        // expert wins of the word game saved before this page existed (sql/9)
        var expert = new List<ExpertRow>();
        try
        {
            expert = await db.Database.SqlQuery<ExpertRow>($"""
                SELECT "StudentId", "Course", "Week", "Wins" FROM content."VocabGameWins"
                """).ToListAsync();
        }
        catch (Exception e) { log.LogWarning(e, "VocabGameWins not readable"); }

        // Ma vie à Paris: the game also keeps its progress in the student's login (user_metadata.mavie).
        // Used for days finished before this page existed. If the API may not read auth.users, it is skipped.
        var meta = new List<MetaRow>();
        try
        {
            meta = await db.Database.SqlQuery<MetaRow>($"""
                SELECT s.id::text AS "StudentId", (u.raw_user_meta_data -> 'mavie')::text AS "Mavie"
                FROM public."Students" s JOIN auth.users u ON u.id::text = s.auth_id::text
                WHERE (u.raw_user_meta_data -> 'mavie') IS NOT NULL
                """).ToListAsync();
        }
        catch (Exception e) { log.LogWarning(e, "auth.users not readable for Ma vie stats"); }

        return Ok(new { Students = students, Plays = plays, Expert = expert, Mavie = meta });
    }
}
