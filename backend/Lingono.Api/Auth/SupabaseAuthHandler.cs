using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace Lingono.Api.Auth;

/// <summary>
/// Reads "Authorization: Bearer &lt;token&gt;" (the token your frontend gets from Supabase login),
/// asks Supabase who that token belongs to, and turns the answer into a logged-in User.
/// Results are cached for 5 minutes so Supabase isn't called on every request.
///
/// ADMIN = an email from "AdminEmails" AND logged in with 2-step verification (code from the
/// authenticator app, Supabase "aal2"). Without the code, the admin is treated like a normal user.
/// To switch the 2-step rule off (not recommended): environment variable AdminRequire2FA = false.
/// </summary>
public class SupabaseAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IHttpClientFactory httpClientFactory,
    IMemoryCache cache,
    IConfiguration config)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Supabase";

    public record SupabaseUser(string Id, string? Email);

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers.Authorization.ToString();
        if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            return AuthenticateResult.NoResult();

        var token = header["Bearer ".Length..].Trim();

        if (!cache.TryGetValue(token, out SupabaseUser? user))
        {
            var request = new HttpRequestMessage(HttpMethod.Get, $"{config["Supabase:Url"]}/auth/v1/user");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            request.Headers.Add("apikey", config["Supabase:AnonKey"]);

            var response = await httpClientFactory.CreateClient().SendAsync(request);
            if (!response.IsSuccessStatusCode)
                return AuthenticateResult.Fail("Invalid or expired login.");

            user = await response.Content.ReadFromJsonAsync<SupabaseUser>();
            if (user is null)
                return AuthenticateResult.Fail("Invalid login.");

            cache.Set(token, user, TimeSpan.FromMinutes(5));
        }

        var adminEmails = config.GetSection("AdminEmails").Get<string[]>() ?? [];
        var require2FA = config["AdminRequire2FA"]?.Trim().ToLowerInvariant() != "false";
        var isAdmin = user!.Email is not null &&
                      adminEmails.Contains(user.Email, StringComparer.OrdinalIgnoreCase) &&
                      (!require2FA || TokenLevel(token) == "aal2");

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id),
            new(ClaimTypes.Email, user.Email ?? ""),
        };
        if (isAdmin) claims.Add(new Claim(ClaimTypes.Role, "Admin"));

        var identity = new ClaimsIdentity(claims, SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }

    /// <summary>
    /// "aal1" = password only, "aal2" = password + code from the authenticator app.
    /// Read from the token itself (Supabase already confirmed above that the token is real).
    /// </summary>
    private static string? TokenLevel(string token)
    {
        try
        {
            var parts = token.Split('.');
            if (parts.Length < 2) return null;
            var payload = parts[1].Replace('-', '+').Replace('_', '/');
            payload = payload.PadRight(payload.Length + (4 - payload.Length % 4) % 4, '=');
            using var json = System.Text.Json.JsonDocument.Parse(Convert.FromBase64String(payload));
            return json.RootElement.TryGetProperty("aal", out var aal) ? aal.GetString() : null;
        }
        catch { return null; }
    }
}
