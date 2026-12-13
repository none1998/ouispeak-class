using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Lingono.Api.Services;

/// <summary>
/// Talks to the Bank of Georgia online payments API (https://api.bog.ge/docs/en/payments/introduction).
/// Needs 2 environment variables on Render (the bank gives them to you in Business Internet Bank):
///     Bog__ClientId       = your client_id
///     Bog__ClientSecret   = your client_secret
/// While they are empty, online payments simply stay switched off.
/// </summary>
public class BogPayments(IHttpClientFactory httpFactory, IConfiguration config)
{
    private const string TokenUrl = "https://oauth2.bog.ge/auth/realms/bog/protocol/openid-connect/token";
    private const string ApiBase = "https://api.bog.ge/payments/v1";

    // the bank's token is valid for a while: keep it instead of asking every time
    private static string? _token;
    private static DateTimeOffset _tokenUntil = DateTimeOffset.MinValue;
    private static readonly SemaphoreSlim TokenLock = new(1, 1);

    private string ClientId => (config["Bog:ClientId"] ?? "").Trim();
    private string ClientSecret => (config["Bog:ClientSecret"] ?? "").Trim();

    /// <summary>true when the bank keys are set on the server.</summary>
    public bool IsConfigured => ClientId.Length > 0 && ClientSecret.Length > 0;

    public record CreatedOrder(string OrderId, string RedirectUrl);
    public record Receipt(string OrderId, string Status, string? ExternalOrderId, decimal? Amount);

    private async Task<string> TokenAsync(CancellationToken ct)
    {
        if (_token != null && DateTimeOffset.UtcNow < _tokenUntil) return _token;
        await TokenLock.WaitAsync(ct);
        try
        {
            if (_token != null && DateTimeOffset.UtcNow < _tokenUntil) return _token;
            using var req = new HttpRequestMessage(HttpMethod.Post, TokenUrl)
            {
                Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "client_credentials" })
            };
            req.Headers.Authorization = new AuthenticationHeaderValue("Basic",
                Convert.ToBase64String(Encoding.UTF8.GetBytes($"{ClientId}:{ClientSecret}")));
            using var res = await httpFactory.CreateClient().SendAsync(req, ct);
            var text = await res.Content.ReadAsStringAsync(ct);
            if (!res.IsSuccessStatusCode) throw new InvalidOperationException($"BOG token error {(int)res.StatusCode}: {text}");
            var json = JsonNode.Parse(text)!;
            _token = json["access_token"]!.GetValue<string>();
            var seconds = json["expires_in"]?.GetValue<int>() ?? 300;
            _tokenUntil = DateTimeOffset.UtcNow.AddSeconds(Math.Max(30, seconds - 60));
            return _token;
        }
        finally { TokenLock.Release(); }
    }

    /// <summary>Creates the payment at the bank. The student must then be sent to RedirectUrl.</summary>
    public async Task<CreatedOrder> CreateOrderAsync(
        string externalOrderId, decimal amount, string currency, string productId, string description,
        string callbackUrl, string successUrl, string failUrl, string? buyerName, CancellationToken ct)
    {
        var body = new JsonObject
        {
            ["callback_url"] = callbackUrl,
            ["external_order_id"] = externalOrderId,
            ["capture"] = "automatic",
            ["ttl"] = 30,
            ["purchase_units"] = new JsonObject
            {
                ["currency"] = currency,
                ["total_amount"] = amount,
                ["basket"] = new JsonArray(new JsonObject
                {
                    ["product_id"] = productId,
                    ["description"] = description,
                    ["quantity"] = 1,
                    ["unit_price"] = amount
                })
            },
            ["redirect_urls"] = new JsonObject { ["success"] = successUrl, ["fail"] = failUrl }
        };
        if (!string.IsNullOrWhiteSpace(buyerName)) body["buyer"] = new JsonObject { ["full_name"] = buyerName };

        using var req = new HttpRequestMessage(HttpMethod.Post, ApiBase + "/ecommerce/orders")
        {
            Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json")
        };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await TokenAsync(ct));
        req.Headers.Add("Accept-Language", "ka");
        req.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        using var res = await httpFactory.CreateClient().SendAsync(req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode) throw new InvalidOperationException($"BOG create order error {(int)res.StatusCode}: {text}");
        var json = JsonNode.Parse(text)!;
        return new CreatedOrder(
            json["id"]!.GetValue<string>(),
            json["_links"]!["redirect"]!["href"]!.GetValue<string>());
    }

    /// <summary>Asks the bank for the real state of a payment (never trust only what arrives from outside).</summary>
    public async Task<Receipt> GetReceiptAsync(string orderId, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, ApiBase + "/receipt/" + Uri.EscapeDataString(orderId));
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await TokenAsync(ct));
        req.Headers.Add("Accept-Language", "ka");
        using var res = await httpFactory.CreateClient().SendAsync(req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode) throw new InvalidOperationException($"BOG receipt error {(int)res.StatusCode}: {text}");
        var json = JsonNode.Parse(text)!;
        decimal? amount = null;
        var raw = json["purchase_units"]?["transfer_amount"] ?? json["purchase_units"]?["request_amount"];
        if (raw != null && decimal.TryParse(raw.ToString(), System.Globalization.NumberStyles.Number,
                System.Globalization.CultureInfo.InvariantCulture, out var a)) amount = a;
        return new Receipt(
            json["order_id"]?.ToString() ?? orderId,
            json["order_status"]?["key"]?.ToString() ?? "",
            json["external_order_id"]?.ToString(),
            amount);
    }

    /// <summary>Bank status → our status (paid / failed / refunded / created).</summary>
    public static string MapStatus(string bogStatus) => bogStatus switch
    {
        "completed" => "paid",
        "rejected" or "blocked" => "failed",
        "refunded" or "refunded_partially" => "refunded",
        _ => "created"   // created, processing, auth_requested, refund_requested, partial_completed…
    };
}
