using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Lingono.Api.Services;

/// <summary>
/// Stripe online payments (Stripe Checkout) — money goes to the French micro-entreprise bank account.
/// No extra NuGet package: plain HTTPS calls to api.stripe.com.
///
/// Settings on Render (Environment) — NEVER in GitHub or in the website code:
///     Stripe__SecretKey       sk_test_...  (test)  or  sk_live_...  (real money)
///     Stripe__WebhookSecret   whsec_...    (Stripe → Développeurs → Webhooks → your endpoint → "Secret de signature")
/// </summary>
public class StripePayments(IHttpClientFactory httpFactory, IConfiguration config)
{
    private const string Api = "https://api.stripe.com/v1/";

    private string SecretKey => (config["Stripe:SecretKey"] ?? "").Trim();
    private string WebhookSecret => (config["Stripe:WebhookSecret"] ?? "").Trim();

    public bool IsConfigured => SecretKey.StartsWith("sk_", StringComparison.Ordinal) || SecretKey.StartsWith("rk_", StringComparison.Ordinal);
    public bool IsTestMode => SecretKey.StartsWith("sk_test_", StringComparison.Ordinal) || SecretKey.StartsWith("rk_test_", StringComparison.Ordinal);

    public record Session(string Id, string? Url, string Status, string PaymentStatus);

    private HttpClient Client()
    {
        var http = httpFactory.CreateClient("stripe");
        http.Timeout = TimeSpan.FromSeconds(25);
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", SecretKey);
        return http;
    }

    private static Session Read(JsonNode? node) => new(
        node?["id"]?.ToString() ?? throw new InvalidOperationException("Stripe: no session id"),
        node?["url"]?.ToString(),
        node?["status"]?.ToString() ?? "",
        node?["payment_status"]?.ToString() ?? "");

    private static async Task<JsonNode?> ReadOrThrow(HttpResponseMessage res, CancellationToken ct)
    {
        var text = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode)
        {
            string? msg = null;
            try { msg = JsonNode.Parse(text)?["error"]?["message"]?.ToString(); } catch { /* not JSON */ }
            throw new InvalidOperationException($"Stripe {(int)res.StatusCode}: {msg ?? text}");
        }
        return JsonNode.Parse(text);
    }

    /// <summary>Creates a Stripe payment page for one month of course. Returns its address (Url).</summary>
    public async Task<Session> CreateCheckoutAsync(Guid paymentId, decimal amount, string currency, string productName,
        string description, string successUrl, string cancelUrl, string? email, CancellationToken ct)
    {
        var cents = (long)Math.Round(amount * 100m, MidpointRounding.AwayFromZero);
        var form = new List<KeyValuePair<string, string>>
        {
            new("mode", "payment"),
            new("locale", "auto"),
            new("client_reference_id", paymentId.ToString()),
            new("metadata[payment_id]", paymentId.ToString()),
            new("payment_intent_data[metadata][payment_id]", paymentId.ToString()),
            new("payment_intent_data[description]", description),
            new("line_items[0][quantity]", "1"),
            new("line_items[0][price_data][currency]", currency.ToLowerInvariant()),
            new("line_items[0][price_data][unit_amount]", cents.ToString(CultureInfo.InvariantCulture)),
            new("line_items[0][price_data][product_data][name]", productName),
            new("line_items[0][price_data][product_data][description]", description),
            new("success_url", successUrl),
            new("cancel_url", cancelUrl),
            // the page stays usable for 1 hour, then the unpaid order is closed
            new("expires_at", DateTimeOffset.UtcNow.AddHours(1).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture)),
        };
        if (!string.IsNullOrWhiteSpace(email)) form.Add(new("customer_email", email.Trim()));

        using var req = new HttpRequestMessage(HttpMethod.Post, Api + "checkout/sessions") { Content = new FormUrlEncodedContent(form) };
        // same order never charged twice, even if the request is sent again
        req.Headers.Add("Idempotency-Key", "ouispeak-" + paymentId.ToString("N"));
        using var res = await Client().SendAsync(req, ct);
        return Read(await ReadOrThrow(res, ct));
    }

    /// <summary>Asks Stripe for the real state of a payment page (we never trust the browser).</summary>
    public async Task<Session> GetSessionAsync(string sessionId, CancellationToken ct)
    {
        using var res = await Client().GetAsync(Api + "checkout/sessions/" + Uri.EscapeDataString(sessionId), ct);
        return Read(await ReadOrThrow(res, ct));
    }

    /// <summary>paid / failed / created — same words as the Payments table.</summary>
    public static string MapStatus(Session s) =>
        s.PaymentStatus is "paid" or "no_payment_required" ? "paid"
        : s.Status == "expired" ? "failed"
        : "created";

    /// <summary>
    /// Checks the "Stripe-Signature" header of a webhook (HMAC-SHA256 of "timestamp.body" with the webhook secret).
    /// Messages older than 5 minutes are refused.
    /// </summary>
    public bool VerifyWebhook(string body, string? signatureHeader)
    {
        if (string.IsNullOrEmpty(WebhookSecret) || string.IsNullOrEmpty(signatureHeader)) return false;
        string? t = null;
        var v1 = new List<string>();
        foreach (var part in signatureHeader.Split(','))
        {
            var kv = part.Split('=', 2);
            if (kv.Length != 2) continue;
            if (kv[0].Trim() == "t") t = kv[1].Trim();
            else if (kv[0].Trim() == "v1") v1.Add(kv[1].Trim());
        }
        if (t == null || v1.Count == 0 || !long.TryParse(t, out var ts)) return false;
        if (Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - ts) > 300) return false;

        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(WebhookSecret));
        var expected = Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(t + "." + body))).ToLowerInvariant();
        var expectedBytes = Encoding.ASCII.GetBytes(expected);
        return v1.Any(sig => CryptographicOperations.FixedTimeEquals(expectedBytes, Encoding.ASCII.GetBytes(sig.ToLowerInvariant())));
    }

    public bool HasWebhookSecret => WebhookSecret.Length > 0;
}
