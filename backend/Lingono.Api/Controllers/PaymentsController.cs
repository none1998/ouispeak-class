using System.Security.Claims;
using System.Text.Json.Nodes;
using Lingono.Api.Data;
using Lingono.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingono.Api.Controllers;

/// <summary>
/// Monthly course fee, paid online (payment.html) — or marked by hand by the admin.
/// Online payment goes through STRIPE (French micro-entreprise → Crédit Agricole) when its key is set,
/// otherwise through Bank of Georgia (kept for later, switched off while its keys are empty).
/// Tables: content."CoursePrices", content."StudentPrices" (personal price = discount), content."Payments"
/// (sql/14_payments.sql + sql/15_payments_eur_discounts.sql). All prices are in EURO.
///
/// Settings on Render (Environment):
///     Stripe__SecretKey, Stripe__WebhookSecret  ← from Stripe (used first when set)
///     Bog__ClientId, Bog__ClientSecret          ← from Bank of Georgia (only used if Stripe is not set)
///     Payments__SiteUrl                  ← optional, default https://class.ouispeak.ge
///     Payments__ApiUrl                   ← optional, the public https address of this API (for the bank's callback)
/// </summary>
[ApiController]
public class PaymentsController(AppDbContext db, IHttpClientFactory httpFactory, IConfiguration config,
    ILogger<PaymentsController> log) : ControllerBase
{
    private BogPayments Bog => new(httpFactory, config);
    private StripePayments Stripe => new(httpFactory, config);

    /// <summary>Online payment is ON when Stripe (first choice) or Bank of Georgia has its keys.</summary>
    private bool OnlineOn => Stripe.IsConfigured || Bog.IsConfigured;
    private string Provider => Stripe.IsConfigured ? "stripe" : Bog.IsConfigured ? "bog" : "none";

    /// <summary>Stripe payment pages have ids starting with "cs_"; the others are Bank of Georgia orders.</summary>
    private static bool IsStripeOrder(string orderId) => orderId.StartsWith("cs_", StringComparison.Ordinal);

    public record StudentRow(string Id, string Course, string Name, bool Active);
    public record PaymentRow(Guid Id, string StudentId, string Course, string Month, decimal Amount, string Currency, string Status,
        string Method, string? BogOrderId, string? Note, DateTime CreatedAt, DateTime? PaidAt);
    public record CheckoutDto(string? Month);
    public record PriceDto(string Course, decimal? Price);
    public record ManualDto(string StudentId, string Month, decimal Amount, string? Note);
    public record StudentPriceDto(string StudentId, decimal? Price, string? Note);
    public record PriceInfo(decimal? CoursePrice, decimal? PersonalPrice);

    /// <summary>All payments are in euro (the bank account must have a EUR account for online payments).</summary>
    private const string Currency = "EUR";

    // Georgia is UTC+4 all year (no summer time)
    private static DateTime GeorgiaNow => DateTime.UtcNow.AddHours(4);
    private static string MonthKey(DateTime d) => d.ToString("yyyy-MM", System.Globalization.CultureInfo.InvariantCulture);
    private static bool IsMonth(string? m) => m != null && System.Text.RegularExpressions.Regex.IsMatch(m, @"^\d{4}-(0[1-9]|1[0-2])$");

    private string SiteUrl => (config["Payments:SiteUrl"] ?? "https://class.ouispeak.ge").TrimEnd('/');
    private string ApiUrl => (config["Payments:ApiUrl"] ?? ("https://" + Request.Host.Value)).TrimEnd('/');

    private async Task<StudentRow?> CurrentStudent()
    {
        var authId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(authId)) return null;
        return (await db.Database.SqlQuery<StudentRow>($"""
            SELECT id::text AS "Id", COALESCE(trim(course), '') AS "Course",
                   trim(COALESCE("firstName", '') || ' ' || COALESCE("lastName", '')) AS "Name",
                   COALESCE(is_active, true) AS "Active"
            FROM public."Students" WHERE auth_id::text = {authId} LIMIT 1
            """).ToListAsync()).FirstOrDefault();
    }

    /// <summary>Normal price of the course + the student's personal price (discount), if you set one.</summary>
    private async Task<PriceInfo> PricesOf(StudentRow student) =>
        (await db.Database.SqlQuery<PriceInfo>($"""
            SELECT (SELECT "MonthlyPrice" FROM content."CoursePrices" WHERE "Course" = {student.Course}) AS "CoursePrice",
                   (SELECT "MonthlyPrice" FROM content."StudentPrices" WHERE "StudentId" = {student.Id}) AS "PersonalPrice"
            """).ToListAsync()).First();

    private Task<List<PaymentRow>> PaymentsOf(string studentId) =>
        db.Database.SqlQuery<PaymentRow>($"""
            SELECT "Id", "StudentId", "Course", "Month", "Amount", "Currency", "Status", "Method", "BogOrderId", "Note", "CreatedAt", "PaidAt"
            FROM content."Payments" WHERE "StudentId" = {studentId}
            ORDER BY "CreatedAt" DESC LIMIT 60
            """).ToListAsync();

    /// <summary>Saves what Stripe / the bank says about one order. A paid payment never goes back to "created"/"failed".
    /// (The column "BogOrderId" holds the order id of either: Stripe "cs_..." or Bank of Georgia.)</summary>
    private async Task<string?> ApplyBankStatus(string bogOrderId)
    {
        string status;
        if (IsStripeOrder(bogOrderId))
            status = StripePayments.MapStatus(await Stripe.GetSessionAsync(bogOrderId, HttpContext.RequestAborted));
        else
            status = BogPayments.MapStatus((await Bog.GetReceiptAsync(bogOrderId, HttpContext.RequestAborted)).Status);
        await db.Database.ExecuteSqlAsync($"""
            UPDATE content."Payments"
            SET "Status" = {status},
                "PaidAt" = CASE WHEN {status} = 'paid' THEN COALESCE("PaidAt", now()) ELSE "PaidAt" END
            WHERE "BogOrderId" = {bogOrderId}
              AND NOT ("Status" = 'paid' AND {status} IN ('created', 'failed'))
              AND COALESCE("Note", '') NOT LIKE 'marked unpaid by admin%'
            """);
        return status;
    }

    // ============================================================
    // STUDENT
    // ============================================================

    /// <summary>What payment.html (and the reminder on the main page) shows.</summary>
    [Authorize]
    [HttpGet("api/payments/status")]
    public async Task<IActionResult> Status()
    {
        var student = await CurrentStudent();
        if (student == null) return NotFound("Student not found.");
        var prices = await PricesOf(student);
        var price = prices.PersonalPrice ?? prices.CoursePrice;
        var now = GeorgiaNow;
        string previous = MonthKey(now.AddMonths(-1)), current = MonthKey(now), next = MonthKey(now.AddMonths(1));
        var payments = await PaymentsOf(student.Id);
        bool Paid(string m) => payments.Any(p => p.Month == m && p.Status == "paid");

        return Ok(new
        {
            Enabled = OnlineOn && price > 0,
            Free = price == 0,
            Configured = OnlineOn,
            Provider,
            student.Name,
            student.Course,
            Price = price,
            CoursePrice = prices.CoursePrice,
            Discount = prices.PersonalPrice != null && prices.CoursePrice != null && prices.PersonalPrice < prices.CoursePrice,
            Currency,
            PreviousMonth = previous,
            CurrentMonth = current,
            NextMonth = next,
            PreviousPaid = Paid(previous),
            CurrentPaid = Paid(current),
            NextPaid = Paid(next),
            Day = now.Day,
            History = payments
                .Where(p => p.Status is "paid" or "refunded")
                .Select(p => new { p.Id, p.Month, p.Amount, p.Currency, p.Status, p.Method, p.PaidAt })
        });
    }

    /// <summary>Starts a payment: creates it at Stripe (or Bank of Georgia) and returns the secure payment page address.</summary>
    [Authorize]
    [HttpPost("api/payments/checkout")]
    public async Task<IActionResult> Checkout(CheckoutDto dto)
    {
        var bog = Bog;
        var stripe = Stripe;
        if (!stripe.IsConfigured && !bog.IsConfigured) return StatusCode(503, "Online payment is not switched on yet.");
        var student = await CurrentStudent();
        if (student == null) return NotFound("Student not found.");
        if (student.Course.Length == 0) return BadRequest("No course.");

        var now = GeorgiaNow;
        var month = string.IsNullOrWhiteSpace(dto.Month) ? MonthKey(now) : dto.Month.Trim();
        // A payment made in December is the fee for DECEMBER (due by the 10th), never for January.
        // Only an unpaid previous month can also be paid. Next month can't be paid in advance.
        if (month != MonthKey(now.AddMonths(-1)) && month != MonthKey(now))
            return BadRequest("You can pay for last month or this month only.");

        var prices = await PricesOf(student);
        var price = prices.PersonalPrice ?? prices.CoursePrice;
        if (price == null) return StatusCode(503, "No price for this course yet.");
        if (price <= 0) return BadRequest("This student studies for free.");

        var alreadyPaid = await db.Database.SqlQuery<int>($"""
            SELECT count(*)::int AS "Value" FROM content."Payments"
            WHERE "StudentId" = {student.Id} AND "Month" = {month} AND "Status" = 'paid'
            """).SingleAsync();
        if (alreadyPaid > 0) return Conflict("This month is already paid.");

        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO content."Payments" ("Id", "StudentId", "Course", "Month", "Amount", "Currency", "Status", "Method")
            VALUES ({id}, {student.Id}, {student.Course}, {month}, {price.Value}, {Currency}, 'created', 'card')
            """);

        if (stripe.IsConfigured)
        {
            try
            {
                var session = await stripe.CreateCheckoutAsync(
                    paymentId: id,
                    amount: price.Value,
                    currency: Currency,
                    productName: $"OuiSpeak — {student.Course}",
                    description: $"{student.Course} — {month} ({student.Name})",
                    successUrl: $"{SiteUrl}/payment.html?paid={id}",
                    cancelUrl: $"{SiteUrl}/payment.html?failed={id}",
                    email: User.FindFirstValue(ClaimTypes.Email),
                    ct: HttpContext.RequestAborted);

                await db.Database.ExecuteSqlAsync($"""
                    UPDATE content."Payments" SET "BogOrderId" = {session.Id} WHERE "Id" = {id}
                    """);
                return Ok(new { PaymentId = id, Url = session.Url });
            }
            catch (Exception ex)
            {
                log.LogError(ex, "Stripe checkout failed");
                await db.Database.ExecuteSqlAsync($"""
                    UPDATE content."Payments" SET "Status" = 'failed', "Note" = 'stripe error' WHERE "Id" = {id}
                    """);
                return StatusCode(502, "The payment service did not answer. Try again.");
            }
        }

        try
        {
            var order = await bog.CreateOrderAsync(
                externalOrderId: $"OuiSpeak-{month}-{id.ToString("N")[..8]}",
                amount: price.Value,
                currency: Currency,
                productId: "course-" + month,
                description: $"{student.Course} — {month}",
                callbackUrl: ApiUrl + "/api/payments/bog/callback",
                successUrl: $"{SiteUrl}/payment.html?paid={id}",
                failUrl: $"{SiteUrl}/payment.html?failed={id}",
                buyerName: student.Name,
                ct: HttpContext.RequestAborted);

            await db.Database.ExecuteSqlAsync($"""
                UPDATE content."Payments" SET "BogOrderId" = {order.OrderId} WHERE "Id" = {id}
                """);
            return Ok(new { PaymentId = id, Url = order.RedirectUrl });
        }
        catch (Exception ex)
        {
            log.LogError(ex, "BOG checkout failed");
            await db.Database.ExecuteSqlAsync($"""
                UPDATE content."Payments" SET "Status" = 'failed', "Note" = 'bank error' WHERE "Id" = {id}
                """);
            return StatusCode(502, "The bank did not answer. Try again.");
        }
    }

    /// <summary>When the student comes back from the bank page: the real result of their payment.</summary>
    [Authorize]
    [HttpGet("api/payments/{id:guid}/check")]
    public async Task<IActionResult> Check(Guid id)
    {
        var student = await CurrentStudent();
        if (student == null) return NotFound("Student not found.");
        var row = (await db.Database.SqlQuery<PaymentRow>($"""
            SELECT "Id", "StudentId", "Course", "Month", "Amount", "Currency", "Status", "Method", "BogOrderId", "Note", "CreatedAt", "PaidAt"
            FROM content."Payments" WHERE "Id" = {id} AND "StudentId" = {student.Id}
            """).ToListAsync()).FirstOrDefault();
        if (row == null) return NotFound("Payment not found.");

        var status = row.Status;
        // the bank's message may arrive a few seconds later: ask the bank directly
        if (status == "created" && row.BogOrderId != null && (IsStripeOrder(row.BogOrderId) ? Stripe.IsConfigured : Bog.IsConfigured))
        {
            try { status = await ApplyBankStatus(row.BogOrderId) ?? status; }
            catch (Exception ex) { log.LogWarning(ex, "Payment status check failed"); }
        }
        return Ok(new { row.Id, row.Month, row.Amount, row.Currency, Status = status });
    }

    // ============================================================
    // BANK → API (called by Bank of Georgia after each payment)
    // We don't trust the message itself: we ask the bank again for the real state.
    // ============================================================
    [AllowAnonymous]
    [HttpPost("api/payments/bog/callback")]
    public async Task<IActionResult> BogCallback()
    {
        string? orderId = null;
        try
        {
            var node = await JsonNode.ParseAsync(Request.Body, cancellationToken: HttpContext.RequestAborted);
            orderId = node?["body"]?["order_id"]?.ToString() ?? node?["order_id"]?.ToString();
        }
        catch { /* not JSON */ }
        if (string.IsNullOrWhiteSpace(orderId)) return BadRequest();

        var known = await db.Database.SqlQuery<int>($"""
            SELECT count(*)::int AS "Value" FROM content."Payments" WHERE "BogOrderId" = {orderId}
            """).SingleAsync();
        if (known == 0) return Ok();   // not one of ours

        try
        {
            await ApplyBankStatus(orderId);
            return Ok();
        }
        catch (Exception ex)
        {
            log.LogError(ex, "BOG callback: receipt failed for {OrderId}", orderId);
            return StatusCode(500);   // the bank will try again
        }
    }

    // ============================================================
    // STRIPE → API (webhook "checkout.session.completed" etc.)
    // Stripe address to enter:  https://<your API on Render>/api/payments/stripe/webhook
    // The signature is checked, and again we ask Stripe for the real state before saving.
    // ============================================================
    [AllowAnonymous]
    [HttpPost("api/payments/stripe/webhook")]
    public async Task<IActionResult> StripeWebhook()
    {
        var stripe = Stripe;
        if (!stripe.IsConfigured) return Ok();
        string body;
        using (var reader = new StreamReader(Request.Body, System.Text.Encoding.UTF8))
            body = await reader.ReadToEndAsync(HttpContext.RequestAborted);

        if (stripe.HasWebhookSecret && !stripe.VerifyWebhook(body, Request.Headers["Stripe-Signature"].ToString()))
        {
            log.LogWarning("Stripe webhook: bad signature");
            return BadRequest();
        }

        string? type = null, sessionId = null;
        try
        {
            var node = JsonNode.Parse(body);
            type = node?["type"]?.ToString();
            sessionId = node?["data"]?["object"]?["id"]?.ToString();
        }
        catch { /* not JSON */ }
        if (type == null || !type.StartsWith("checkout.session.", StringComparison.Ordinal)
            || string.IsNullOrWhiteSpace(sessionId) || !IsStripeOrder(sessionId)) return Ok();   // other events: ignored

        var known = await db.Database.SqlQuery<int>($"""
            SELECT count(*)::int AS "Value" FROM content."Payments" WHERE "BogOrderId" = {sessionId}
            """).SingleAsync();
        if (known == 0) return Ok();   // not one of ours

        try
        {
            await ApplyBankStatus(sessionId);
            return Ok();
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Stripe webhook: session check failed for {SessionId}", sessionId);
            return StatusCode(500);   // Stripe will try again
        }
    }

    // ============================================================
    // ADMIN (payments-admin.html)
    // ============================================================

    /// <summary>All courses with their monthly price.</summary>
    [Authorize(Policy = "Admin")]
    [HttpGet("api/admin/payments/prices")]
    public async Task<IActionResult> Prices()
    {
        var rows = await db.Database.SqlQuery<PriceRow>($"""
            WITH names AS (
                SELECT trim("Name") AS c FROM content."Courses"
                UNION SELECT trim(course) FROM public."Students" WHERE COALESCE(trim(course), '') <> ''
                UNION SELECT "Course" FROM content."CoursePrices"
            )
            SELECT n.c AS "Course", p."MonthlyPrice" AS "Price",
                   (SELECT count(*)::int FROM public."Students" s WHERE trim(s.course) = n.c AND COALESCE(s.is_active, true)) AS "Students"
            FROM names n LEFT JOIN content."CoursePrices" p ON p."Course" = n.c
            WHERE COALESCE(n.c, '') <> ''
            ORDER BY n.c
            """).ToListAsync();
        return Ok(new { Configured = OnlineOn, Provider, StripeTestMode = Stripe.IsTestMode, StripeWebhook = Stripe.HasWebhookSecret, Currency, Courses = rows });
    }
    public record PriceRow(string Course, decimal? Price, int Students);

    [Authorize(Policy = "Admin")]
    [HttpPut("api/admin/payments/prices")]
    public async Task<IActionResult> SetPrice(PriceDto dto)
    {
        var course = (dto.Course ?? "").Trim();
        if (course.Length == 0) return BadRequest("Course is empty.");
        if (dto.Price is null or <= 0m)
        {
            await db.Database.ExecuteSqlAsync($"""DELETE FROM content."CoursePrices" WHERE "Course" = {course}""");
            return Ok(new { course, Price = (decimal?)null });
        }
        if (dto.Price > 100000m) return BadRequest("Price too big.");
        var price = Math.Round(dto.Price.Value, 2);
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO content."CoursePrices" ("Course", "MonthlyPrice", "UpdatedAt") VALUES ({course}, {price}, now())
            ON CONFLICT ("Course") DO UPDATE SET "MonthlyPrice" = EXCLUDED."MonthlyPrice", "UpdatedAt" = now()
            """);
        return Ok(new { course, Price = price });
    }

    /// <summary>Every student with: paid or not for the chosen month.</summary>
    [Authorize(Policy = "Admin")]
    [HttpGet("api/admin/payments")]
    public async Task<IActionResult> Month([FromQuery] string? month)
    {
        var m = IsMonth(month) ? month! : MonthKey(GeorgiaNow);
        var rows = await db.Database.SqlQuery<AdminRow>($"""
            SELECT s.id::text AS "StudentId",
                   trim(COALESCE(s."firstName", '') || ' ' || COALESCE(s."lastName", '')) AS "Name",
                   COALESCE(trim(s.course), '') AS "Course",
                   COALESCE(s.is_active, true) AS "Active",
                   COALESCE(sp."MonthlyPrice", pr."MonthlyPrice") AS "Price",
                   pr."MonthlyPrice" AS "CoursePrice",
                   sp."MonthlyPrice" AS "PersonalPrice",
                   sp."Note" AS "PriceNote",
                   pay."Id" AS "PaymentId", pay."Amount" AS "PaidAmount", pay."PaidAt" AS "PaidAt", pay."Method" AS "Method", pay."Note" AS "Note",
                   COALESCE(cnt.n, 0) AS "PaidCount"
            FROM public."Students" s
            LEFT JOIN content."CoursePrices" pr ON pr."Course" = trim(s.course)
            LEFT JOIN content."StudentPrices" sp ON sp."StudentId" = s.id::text
            LEFT JOIN LATERAL (
                SELECT p."Id", p."Amount", p."PaidAt", p."Method", p."Note" FROM content."Payments" p
                WHERE p."StudentId" = s.id::text AND p."Month" = {m} AND p."Status" = 'paid'
                ORDER BY p."PaidAt" DESC NULLS LAST LIMIT 1) pay ON true
            LEFT JOIN LATERAL (
                SELECT count(*)::int AS n FROM content."Payments" p
                WHERE p."StudentId" = s.id::text AND p."Month" = {m} AND p."Status" = 'paid') cnt ON true
            ORDER BY (pay."Id" IS NULL) DESC, trim(s.course), "Name"
            """).ToListAsync();
        return Ok(new { Month = m, Currency, Rows = rows });
    }
    public record AdminHistoryRow(Guid Id, string Month, string Course, decimal Amount, string Currency, string Status,
        string Method, string? Note, DateTime CreatedAt, DateTime? PaidAt);

    /// <summary>All payments of one student (admin: "history" button next to the name).
    /// Unfinished card attempts (student left the payment page) are not listed.</summary>
    [Authorize(Policy = "Admin")]
    [HttpGet("api/admin/payments/student/{studentId}")]
    public async Task<IActionResult> StudentHistory(string studentId)
    {
        var id = (studentId ?? "").Trim();
        var rows = await db.Database.SqlQuery<AdminHistoryRow>($"""
            SELECT "Id", "Month", "Course", "Amount", "Currency", "Status", "Method", "Note", "CreatedAt", "PaidAt"
            FROM content."Payments"
            WHERE "StudentId" = {id}
              AND ("Status" IN ('paid', 'refunded') OR COALESCE("Note", '') LIKE 'marked unpaid by admin%')
            ORDER BY "Month" DESC, COALESCE("PaidAt", "CreatedAt") DESC
            LIMIT 200
            """).ToListAsync();
        return Ok(new { StudentId = id, Rows = rows });
    }

    public record AdminRow(string StudentId, string Name, string Course, bool Active, decimal? Price,
        decimal? CoursePrice, decimal? PersonalPrice, string? PriceNote,
        Guid? PaymentId, decimal? PaidAmount, DateTime? PaidAt, string? Method, string? Note, int PaidCount);

    /// <summary>The student paid you another way (cash, bank transfer…): mark the month as paid.</summary>
    [Authorize(Policy = "Admin")]
    [HttpPost("api/admin/payments/manual")]
    public async Task<IActionResult> Manual(ManualDto dto)
    {
        if (!IsMonth(dto.Month)) return BadRequest("Bad month.");
        if (dto.Amount < 0 || dto.Amount > 100000) return BadRequest("Bad amount.");
        var course = (await db.Database.SqlQuery<string>($"""
            SELECT COALESCE(trim(course), '') AS "Value" FROM public."Students" WHERE id::text = {dto.StudentId}
            """).ToListAsync()).FirstOrDefault();
        if (course == null) return NotFound("Student not found.");
        var note = string.IsNullOrWhiteSpace(dto.Note) ? "" : dto.Note.Trim()[..Math.Min(dto.Note.Trim().Length, 200)];
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO content."Payments" ("Id", "StudentId", "Course", "Month", "Amount", "Currency", "Status", "Method", "Note", "PaidAt")
            VALUES ({id}, {dto.StudentId}, {course}, {dto.Month}, {Math.Round(dto.Amount, 2)}, {Currency}, 'paid', 'manual', NULLIF({note}, ''), now())
            """);
        return Ok(new { Id = id });
    }

    /// <summary>Personal monthly price for one student (discount). 0 = free. Price empty = back to the normal course price.</summary>
    [Authorize(Policy = "Admin")]
    [HttpPut("api/admin/payments/student-price")]
    public async Task<IActionResult> SetStudentPrice(StudentPriceDto dto)
    {
        var studentId = (dto.StudentId ?? "").Trim();
        var exists = await db.Database.SqlQuery<int>($"""
            SELECT count(*)::int AS "Value" FROM public."Students" WHERE id::text = {studentId}
            """).SingleAsync();
        if (exists == 0) return NotFound("Student not found.");
        if (dto.Price is null)   // empty = back to the normal course price
        {
            await db.Database.ExecuteSqlAsync($"""DELETE FROM content."StudentPrices" WHERE "StudentId" = {studentId}""");
            return Ok(new { StudentId = studentId, Price = (decimal?)null });
        }
        if (dto.Price < 0m || dto.Price > 100000m) return BadRequest("Bad price.");
        var price = Math.Round(dto.Price.Value, 2);   // 0 = free
        var note = string.IsNullOrWhiteSpace(dto.Note) ? "" : dto.Note.Trim()[..Math.Min(dto.Note.Trim().Length, 200)];
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO content."StudentPrices" ("StudentId", "MonthlyPrice", "Note", "UpdatedAt")
            VALUES ({studentId}, {price}, NULLIF({note}, ''), now())
            ON CONFLICT ("StudentId") DO UPDATE SET "MonthlyPrice" = EXCLUDED."MonthlyPrice", "Note" = EXCLUDED."Note", "UpdatedAt" = now()
            """);
        return Ok(new { StudentId = studentId, Price = price });
    }

    public record UnpaidDto(string StudentId, string Month);

    /// <summary>
    /// Marks a month as NOT paid for one student (after you confirmed on the admin page).
    /// Payments marked by hand are deleted; card payments are kept for your records but no longer count as paid.
    /// It does not send any money back: refund a card payment in Stripe (Payments → the payment → Refund).
    /// </summary>
    [Authorize(Policy = "Admin")]
    [HttpPost("api/admin/payments/unpaid")]
    public async Task<IActionResult> MarkUnpaid(UnpaidDto dto)
    {
        if (!IsMonth(dto.Month)) return BadRequest("Bad month.");
        var studentId = (dto.StudentId ?? "").Trim();
        var removed = await db.Database.ExecuteSqlAsync($"""
            DELETE FROM content."Payments"
            WHERE "StudentId" = {studentId} AND "Month" = {dto.Month} AND "Status" = 'paid' AND "Method" = 'manual'
            """);
        var cancelled = await db.Database.ExecuteSqlAsync($"""
            UPDATE content."Payments"
            SET "Status" = 'failed',
                "Note" = left('marked unpaid by admin ' || to_char(now(), 'YYYY-MM-DD') || COALESCE(' · ' || "Note", ''), 200)
            WHERE "StudentId" = {studentId} AND "Month" = {dto.Month} AND "Status" = 'paid'
            """);
        if (removed + cancelled == 0) return NotFound("This month was not paid.");
        return Ok(new { Removed = removed, Cancelled = cancelled });
    }

    /// <summary>Removes a payment you marked by hand (online card payments can't be removed here).</summary>
    [Authorize(Policy = "Admin")]
    [HttpDelete("api/admin/payments/{id:guid}")]
    public async Task<IActionResult> DeleteManual(Guid id)
    {
        var n = await db.Database.ExecuteSqlAsync($"""
            DELETE FROM content."Payments" WHERE "Id" = {id} AND "Method" = 'manual'
            """);
        return n == 0 ? NotFound("Only payments marked by hand can be removed.") : NoContent();
    }
}
