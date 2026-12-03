using System.Security.Claims;
using System.Text.RegularExpressions;
using Lingono.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingono.Api.Controllers;

/// <summary>
/// "Mon journal" — the student's own diary pages (text, stickers, drawing, photos).
/// One page per day. Private: only the logged-in student can read or change their pages
/// (there is no admin screen for them).
/// Table: content."JournalPages" (sql/12_journal_pages.sql).
/// The AI notes about homework mistakes are in DiaryController (api/diary).
/// </summary>
[ApiController]
[Authorize]
public class JournalController(AppDbContext db) : ControllerBase
{
    private const int MaxPageChars = 3_000_000;   // text + stickers + drawing + small photos

    public record PageDto(string Data);
    public record PageInfo(string Date, DateTime UpdatedAt);
    public record PageRow(string Date, string Data, DateTime UpdatedAt);

    private async Task<string?> StudentId()
    {
        var authId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(authId)) return null;
        return (await db.Database.SqlQuery<string>($"""
            SELECT id::text AS "Value" FROM public."Students" WHERE auth_id::text = {authId} LIMIT 1
            """).ToListAsync()).FirstOrDefault();
    }

    private static bool TryDate(string date, out DateOnly d)
    {
        d = default;
        if (!Regex.IsMatch(date ?? "", @"^\d{4}-\d{2}-\d{2}$") || !DateOnly.TryParse(date, out d)) return false;
        // no pages in the future (+1 day for time zones)
        return d <= DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1);
    }

    // Which days have a page (newest first) — the pages themselves are loaded one by one
    [HttpGet("api/journal")]
    public async Task<IActionResult> List()
    {
        var id = await StudentId();
        if (id == null) return Ok(new { Pages = Array.Empty<PageInfo>() });
        var pages = await db.Database.SqlQuery<PageInfo>($"""
            SELECT to_char("EntryDate", 'YYYY-MM-DD') AS "Date", "UpdatedAt"
            FROM content."JournalPages" WHERE "StudentId" = {id}
            ORDER BY "EntryDate" DESC LIMIT 1000
            """).ToListAsync();
        return Ok(new { Pages = pages });
    }

    [HttpGet("api/journal/{date}")]
    public async Task<IActionResult> Get(string date)
    {
        if (!TryDate(date, out var d)) return BadRequest("Bad date.");
        var id = await StudentId();
        if (id == null) return NotFound();
        var page = (await db.Database.SqlQuery<PageRow>($"""
            SELECT to_char("EntryDate", 'YYYY-MM-DD') AS "Date", "Data", "UpdatedAt"
            FROM content."JournalPages" WHERE "StudentId" = {id} AND "EntryDate" = {d}
            """).ToListAsync()).FirstOrDefault();
        return Ok(page ?? new PageRow(date, "", DateTime.MinValue));
    }

    [HttpPut("api/journal/{date}")]
    [RequestSizeLimit(4_000_000)]
    public async Task<IActionResult> Save(string date, PageDto dto)
    {
        if (!TryDate(date, out var d)) return BadRequest("Bad date.");
        if (dto.Data == null || dto.Data.Length > MaxPageChars) return BadRequest("Page is too big.");
        var id = await StudentId();
        if (id == null) return NotFound("Student not found.");
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO content."JournalPages" ("StudentId", "EntryDate", "Data", "UpdatedAt")
            VALUES ({id}, {d}, {dto.Data}, now())
            ON CONFLICT ("StudentId", "EntryDate") DO UPDATE SET "Data" = EXCLUDED."Data", "UpdatedAt" = now()
            """);
        return Ok(new { Saved = true });
    }

    [HttpDelete("api/journal/{date}")]
    public async Task<IActionResult> Delete(string date)
    {
        if (!TryDate(date, out var d)) return BadRequest("Bad date.");
        var id = await StudentId();
        if (id == null) return NotFound();
        await db.Database.ExecuteSqlAsync($"""
            DELETE FROM content."JournalPages" WHERE "StudentId" = {id} AND "EntryDate" = {d}
            """);
        return Ok(new { Deleted = true });
    }
}
