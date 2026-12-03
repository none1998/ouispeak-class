using System.Security.Claims;
using System.Text.RegularExpressions;
using Lingono.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingono.Api.Controllers;

/// <summary>
/// "შეცდომების დღიური" (mistakes diary).
/// The exercises page writes one note each time the student sends or downloads homework
/// (only when there are new mistakes). Notes of the same day are shown on the same diary page.
/// Table: content."MistakeDiary" (sql/11_mistake_diary.sql).
/// </summary>
[ApiController]
[Authorize]
public class DiaryController(AppDbContext db) : ControllerBase
{
    public record NewNote(string Date, int Week, string? WeekLabel, string Data, string Signature, string? Source);
    public record StudentRow(string Id, string Course);
    public record NoteRow(long Id, string Date, int Week, string WeekLabel, string Course, string Data, string Signature, string Source, DateTime CreatedAt);

    private async Task<StudentRow?> CurrentStudent()
    {
        var authId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(authId)) return null;
        return (await db.Database.SqlQuery<StudentRow>($"""
            SELECT id::text AS "Id", COALESCE(trim(course), '') AS "Course"
            FROM public."Students" WHERE auth_id::text = {authId} LIMIT 1
            """).ToListAsync()).FirstOrDefault();
    }

    // All notes of the logged-in student, newest first
    [HttpGet("api/diary")]
    public async Task<IActionResult> List()
    {
        var student = await CurrentStudent();
        if (student == null) return Ok(new { Notes = Array.Empty<NoteRow>() });
        var notes = await db.Database.SqlQuery<NoteRow>($"""
            SELECT "Id", to_char("EntryDate", 'YYYY-MM-DD') AS "Date", "Week", "WeekLabel", "Course", "Data", "Signature", "Source", "CreatedAt"
            FROM content."MistakeDiary"
            WHERE "StudentId" = {student.Id}
            ORDER BY "EntryDate" DESC, "CreatedAt" DESC
            LIMIT 500
            """).ToListAsync();
        return Ok(new { Notes = notes });
    }

    // Adds a note. The same homework sent again with the same answers (same signature) is not added twice.
    [HttpPost("api/diary")]
    public async Task<IActionResult> Add(NewNote dto)
    {
        if (!Regex.IsMatch(dto.Date ?? "", @"^\d{4}-\d{2}-\d{2}$")) return BadRequest("Bad date.");
        if (!DateOnly.TryParse(dto.Date, out var date)) return BadRequest("Bad date.");
        if (dto.Week < 0 || dto.Week > 200) return BadRequest("Bad week.");
        if (string.IsNullOrWhiteSpace(dto.Data) || dto.Data.Length > 12000) return BadRequest("Bad note.");
        if (string.IsNullOrWhiteSpace(dto.Signature) || dto.Signature.Length > 100) return BadRequest("Bad signature.");
        var student = await CurrentStudent();
        if (student == null) return NotFound("Student not found.");

        var source = dto.Source == "pdf" ? "pdf" : "send";
        var label = (dto.WeekLabel ?? "").Trim();
        if (label.Length > 60) label = label[..60];

        var ids = await db.Database.SqlQuery<long>($"""
            INSERT INTO content."MistakeDiary" ("StudentId", "Course", "Week", "WeekLabel", "EntryDate", "Data", "Signature", "Source")
            VALUES ({student.Id}, {student.Course}, {dto.Week}, {label}, {date}, {dto.Data}, {dto.Signature}, {source})
            ON CONFLICT ("StudentId", "Course", "Week", "Signature") DO NOTHING
            RETURNING "Id" AS "Value"
            """).ToListAsync();
        return Ok(new { Added = ids.Count > 0, Id = ids.FirstOrDefault() });
    }
}
