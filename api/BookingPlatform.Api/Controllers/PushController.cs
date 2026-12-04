using BookingPlatform.Api.Data;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

public record PushSubscribeRequest(
    string BookingCode,
    string Endpoint,
    string P256dh,
    string Auth,
    bool SendWelcome = true
);

public record PushActionRequest(
    string BookingCode,
    string Endpoint
);

[ApiController]
[Route("api/public/{slug}/push")]
public class PushController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly PushNotificationService _pushService;

    public PushController(AppDbContext db, PushNotificationService pushService)
    {
        _db = db;
        _pushService = pushService;
    }

    [HttpGet("vapid-key")]
    public async Task<IActionResult> GetVapidKey(string slug, CancellationToken ct)
    {
        var cleanSlug = slug.Trim().ToLowerInvariant();
        var exists = await _db.Businesses.AsNoTracking().AnyAsync(b => b.Slug == cleanSlug && b.IsActive, ct);
        if (!exists) return NotFound(new { error = "Negocio no encontrado." });

        var vapid = await _pushService.GetOrCreateVapidConfigAsync(_db, ct);
        return Ok(new { publicKey = vapid.PublicKey });
    }

    [HttpPost("subscribe")]
    public async Task<IActionResult> Subscribe(string slug, [FromBody] PushSubscribeRequest req, CancellationToken ct)
    {
        var cleanSlug = slug.Trim().ToLowerInvariant();
        var cleanCode = (req.BookingCode ?? string.Empty).Trim().ToUpperInvariant();
        var endpoint = (req.Endpoint ?? string.Empty).Trim();
        var p256dh = (req.P256dh ?? string.Empty).Trim();
        var auth = (req.Auth ?? string.Empty).Trim();

        if (string.IsNullOrWhiteSpace(cleanCode) || string.IsNullOrWhiteSpace(endpoint) ||
            string.IsNullOrWhiteSpace(p256dh) || string.IsNullOrWhiteSpace(auth))
        {
            return BadRequest(new { error = "Datos de suscripción push incompletos." });
        }

        if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
        {
            return BadRequest(new { error = "Endpoint push inválido." });
        }

        var business = await _db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Slug == cleanSlug && b.IsActive, ct);
        if (business is null) return NotFound(new { error = "Negocio no encontrado." });

        var booking = await _db.Bookings.AsNoTracking()
            .FirstOrDefaultAsync(b => b.BusinessId == business.Id && b.Code == cleanCode, ct);
        if (booking is null) return NotFound(new { error = "Cita no encontrada." });
        if (booking.Status == BookingStatuses.Cancelled)
            return Conflict(new { error = "Esta cita fue cancelada." });

        var sub = await _db.BookingPushSubscriptions
            .FirstOrDefaultAsync(s => s.BookingId == booking.Id && s.Endpoint == endpoint, ct);

        if (sub is null)
        {
            sub = new BookingPushSubscription
            {
                BusinessId = business.Id,
                BookingId = booking.Id,
                BookingCode = booking.Code,
                Endpoint = endpoint,
                P256dh = p256dh,
                Auth = auth,
                IsActive = true,
                CreatedAtUtc = DateTime.UtcNow,
            };
            _db.BookingPushSubscriptions.Add(sub);
        }
        else
        {
            sub.P256dh = p256dh;
            sub.Auth = auth;
            sub.IsActive = true;
        }

        await _db.SaveChangesAsync(ct);

        var welcomeSent = false;
        if (req.SendWelcome)
        {
            var vapid = await _pushService.GetOrCreateVapidConfigAsync(_db, ct);
            var sendRes = await _pushService.SendPayloadAsync(sub, vapid, new
            {
                title = $"🔔 Recordatorios activados · {business.Name}",
                body = $"Te avisaremos 1 día, 2 horas y 30 min antes de tu cita #{booking.Code}.",
                url = "/index.html#reservar",
                tag = $"booking-welcome-{booking.Code}",
                bookingCode = booking.Code,
            }, ct);
            welcomeSent = sendRes.Ok;
        }

        return Ok(new
        {
            ok = true,
            bookingCode = booking.Code,
            reminders = new[] { "24h", "2h", "30m" },
            welcomeSent,
        });
    }

    [HttpPost("unsubscribe")]
    public async Task<IActionResult> Unsubscribe(string slug, [FromBody] PushActionRequest req, CancellationToken ct)
    {
        var cleanSlug = slug.Trim().ToLowerInvariant();
        var cleanCode = (req.BookingCode ?? string.Empty).Trim().ToUpperInvariant();
        var endpoint = (req.Endpoint ?? string.Empty).Trim();

        var business = await _db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Slug == cleanSlug && b.IsActive, ct);
        if (business is null) return NotFound(new { error = "Negocio no encontrado." });

        var subs = await _db.BookingPushSubscriptions
            .Where(s => s.BusinessId == business.Id && s.BookingCode == cleanCode && s.Endpoint == endpoint && s.IsActive)
            .ToListAsync(ct);

        foreach (var s in subs) s.IsActive = false;
        await _db.SaveChangesAsync(ct);

        return Ok(new { ok = true, deactivated = subs.Count });
    }

    [HttpPost("test")]
    public async Task<IActionResult> SendTest(string slug, [FromBody] PushActionRequest req, CancellationToken ct)
    {
        var cleanSlug = slug.Trim().ToLowerInvariant();
        var cleanCode = (req.BookingCode ?? string.Empty).Trim().ToUpperInvariant();
        var endpoint = (req.Endpoint ?? string.Empty).Trim();

        var business = await _db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Slug == cleanSlug && b.IsActive, ct);
        if (business is null) return NotFound(new { error = "Negocio no encontrado." });

        var sub = await _db.BookingPushSubscriptions
            .FirstOrDefaultAsync(s => s.BusinessId == business.Id && s.BookingCode == cleanCode && s.Endpoint == endpoint && s.IsActive, ct);
        if (sub is null) return NotFound(new { error = "No hay una suscripción activa para este dispositivo." });

        var vapid = await _pushService.GetOrCreateVapidConfigAsync(_db, ct);
        var res = await _pushService.SendPayloadAsync(sub, vapid, new
        {
            title = $"✅ Prueba de aviso · {business.Name}",
            body = $"Las alertas funcionan en tu móvil. Te avisaremos 1 día, 2h y 30 min antes (#{cleanCode}).",
            url = "/index.html#reservar",
            tag = $"booking-test-{cleanCode}",
            bookingCode = cleanCode,
        }, ct);

        if (!res.Ok)
        {
            if (res.Gone)
            {
                sub.IsActive = false;
                await _db.SaveChangesAsync(ct);
            }
            return StatusCode(502, new { ok = false, error = res.Error ?? "No se pudo entregar la notificación push." });
        }

        return Ok(new { ok = true });
    }
}
