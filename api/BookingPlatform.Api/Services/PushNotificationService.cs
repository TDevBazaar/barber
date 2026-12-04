using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using BookingPlatform.Api.Data;
using BookingPlatform.Api.Entities;
using Lib.Net.Http.WebPush;
using Lib.Net.Http.WebPush.Authentication;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Services;

public class PushNotificationService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _config;
    private readonly ILogger<PushNotificationService> _logger;
    private readonly SemaphoreSlim _processLock = new(1, 1);
    private DateTime _lastRunUtc = DateTime.MinValue;

    public PushNotificationService(
        IServiceScopeFactory scopeFactory,
        IHttpClientFactory httpClientFactory,
        IConfiguration config,
        ILogger<PushNotificationService> logger)
    {
        _scopeFactory = scopeFactory;
        _httpClientFactory = httpClientFactory;
        _config = config;
        _logger = logger;
    }

    public static (string PublicKey, string PrivateKey) GenerateVapidKeyPair()
    {
        using var ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var p = ecdsa.ExportParameters(includePrivateParameters: true);

        var x = PadLeft32(p.Q.X ?? throw new InvalidOperationException("Invalid EC Q.X"));
        var y = PadLeft32(p.Q.Y ?? throw new InvalidOperationException("Invalid EC Q.Y"));
        var d = PadLeft32(p.D ?? throw new InvalidOperationException("Invalid EC D"));

        var uncompressedPublic = new byte[65];
        uncompressedPublic[0] = 0x04;
        Buffer.BlockCopy(x, 0, uncompressedPublic, 1, 32);
        Buffer.BlockCopy(y, 0, uncompressedPublic, 33, 32);

        return (Base64UrlEncode(uncompressedPublic), Base64UrlEncode(d));
    }

    public async Task<PushVapidConfig> GetOrCreateVapidConfigAsync(AppDbContext db, CancellationToken ct = default)
    {
        var existing = await db.PushVapidConfigs.FirstOrDefaultAsync(x => x.Id == 1, ct);
        if (existing is not null && !string.IsNullOrWhiteSpace(existing.PublicKey) && !string.IsNullOrWhiteSpace(existing.PrivateKey))
        {
            return existing;
        }

        var cfgPublic = _config["WebPush:PublicKey"];
        var cfgPrivate = _config["WebPush:PrivateKey"];
        var cfgSubject = _config["WebPush:Subject"] ?? "mailto:notificaciones@gestionbiss.somee.com";

        string pub;
        string priv;
        if (!string.IsNullOrWhiteSpace(cfgPublic) && !string.IsNullOrWhiteSpace(cfgPrivate))
        {
            pub = cfgPublic.Trim();
            priv = cfgPrivate.Trim();
        }
        else
        {
            (pub, priv) = GenerateVapidKeyPair();
        }

        if (existing is null)
        {
            existing = new PushVapidConfig
            {
                Id = 1,
                PublicKey = pub,
                PrivateKey = priv,
                Subject = cfgSubject,
                CreatedAtUtc = DateTime.UtcNow,
            };
            db.PushVapidConfigs.Add(existing);
        }
        else
        {
            existing.PublicKey = pub;
            existing.PrivateKey = priv;
            existing.Subject = cfgSubject;
        }

        await db.SaveChangesAsync(ct);
        return existing;
    }

    public async Task<(bool Ok, bool Gone, string? Error)> SendPayloadAsync(
        BookingPushSubscription sub,
        PushVapidConfig vapid,
        object payload,
        CancellationToken ct = default)
    {
        try
        {
            var httpClient = _httpClientFactory.CreateClient("WebPush");
            var pushClient = new PushServiceClient(httpClient)
            {
                DefaultAuthentication = new VapidAuthentication(vapid.PublicKey, vapid.PrivateKey)
                {
                    Subject = vapid.Subject,
                },
            };

            var subscription = new PushSubscription
            {
                Endpoint = sub.Endpoint,
            };
            subscription.SetKey(PushEncryptionKeyName.P256DH, sub.P256dh);
            subscription.SetKey(PushEncryptionKeyName.Auth, sub.Auth);

            var json = JsonSerializer.Serialize(payload);
            var message = new PushMessage(json)
            {
                Urgency = PushMessageUrgency.High,
                TimeToLive = 3600,
            };

            await pushClient.RequestPushMessageDeliveryAsync(subscription, message, ct);
            return (true, false, null);
        }
        catch (PushServiceClientException ex)
        {
            var isGone = ex.StatusCode == HttpStatusCode.Gone || ex.StatusCode == HttpStatusCode.NotFound;
            _logger.LogWarning(ex, "WebPush delivery failed (status {Status}) for booking {Code}", ex.StatusCode, sub.BookingCode);
            return (false, isGone, $"Push HTTP {(int)ex.StatusCode}: {ex.Message}");
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "WebPush unexpected error for booking {Code}", sub.BookingCode);
            return (false, false, ex.Message);
        }
    }

    /// <summary>
    /// Permite disparar una revisión sin bloquear la petición HTTP (por ejemplo desde /api/health)
    /// si han pasado al menos 90 segundos desde la última ejecución.
    /// </summary>
    public void TriggerDueCheckIfStale()
    {
        if ((DateTime.UtcNow - _lastRunUtc).TotalSeconds < 90)
            return;

        _ = Task.Run(async () =>
        {
            try
            {
                await ProcessDueRemindersAsync(CancellationToken.None);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Background push reminder trigger failed.");
            }
        });
    }

    public async Task<int> ProcessDueRemindersAsync(CancellationToken ct = default)
    {
        if (!await _processLock.WaitAsync(0, ct))
            return 0;

        try
        {
            _lastRunUtc = DateTime.UtcNow;
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var activeSubs = await db.BookingPushSubscriptions
                .Include(s => s.Booking)
                .Include(s => s.Business)
                .Where(s => s.IsActive)
                .ToListAsync(ct);

            if (activeSubs.Count == 0)
                return 0;

            var vapid = await GetOrCreateVapidConfigAsync(db, ct);
            var nowUtc = DateTime.UtcNow;
            var sentCount = 0;

            foreach (var sub in activeSubs)
            {
                if (sub.Booking is null || sub.Business is null)
                {
                    sub.IsActive = false;
                    continue;
                }

                if (sub.Booking.Status == BookingStatuses.Cancelled || sub.Booking.Status == BookingStatuses.Completed)
                {
                    sub.IsActive = false;
                    continue;
                }

                var tz = ResolveTimeZone(sub.Business.TimeZone);
                var nowLocal = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, tz);
                var appointmentLocal = sub.Booking.Date.ToDateTime(sub.Booking.StartTime);
                var remaining = appointmentLocal - nowLocal;

                if (remaining <= TimeSpan.Zero)
                {
                    sub.IsActive = false;
                    continue;
                }

                var time12h = FormatTime12h(sub.Booking.StartTime);
                var dateEs = appointmentLocal.ToString("dd/MM", CultureInfo.InvariantCulture);
                var bizName = sub.Business.Name;
                var svcName = sub.Booking.ServiceNameSnapshot;
                var code = sub.Booking.Code;

                // 1) Recordatorio: 30 minutos antes
                if (sub.Reminder30mSentAtUtc is null && remaining <= TimeSpan.FromMinutes(35))
                {
                    var result = await SendPayloadAsync(sub, vapid, new
                    {
                        title = $"⏰ Tu cita en {bizName} es en 30 min",
                        body = $"{svcName} hoy a las {time12h} (#{code}). ¡Te esperamos!",
                        url = "/index.html#reservar",
                        tag = $"booking-30m-{code}",
                        bookingCode = code,
                    }, ct);

                    if (result.Ok)
                    {
                        sub.Reminder30mSentAtUtc = nowUtc;
                        sub.Reminder2hSentAtUtc ??= nowUtc;
                        sub.Reminder24hSentAtUtc ??= nowUtc;
                        sentCount++;
                    }
                    else if (result.Gone)
                    {
                        sub.IsActive = false;
                    }
                    continue;
                }

                // 2) Recordatorio: 2 horas antes
                if (sub.Reminder2hSentAtUtc is null &&
                    remaining <= TimeSpan.FromHours(2).Add(TimeSpan.FromMinutes(10)) &&
                    remaining > TimeSpan.FromMinutes(40))
                {
                    var result = await SendPayloadAsync(sub, vapid, new
                    {
                        title = $"💈 Tu cita en {bizName} es en 2 horas",
                        body = $"{svcName} hoy a las {time12h} (#{code}).",
                        url = "/index.html#reservar",
                        tag = $"booking-2h-{code}",
                        bookingCode = code,
                    }, ct);

                    if (result.Ok)
                    {
                        sub.Reminder2hSentAtUtc = nowUtc;
                        sub.Reminder24hSentAtUtc ??= nowUtc;
                        sentCount++;
                    }
                    else if (result.Gone)
                    {
                        sub.IsActive = false;
                    }
                    continue;
                }

                // 3) Recordatorio: 1 día antes (solo si la cita se reservó con >= 20h de antelación)
                var createdLocal = TimeZoneInfo.ConvertTimeFromUtc(
                    DateTime.SpecifyKind(sub.Booking.CreatedAtUtc, DateTimeKind.Utc), tz);
                var bookedLeadTime = appointmentLocal - createdLocal;

                if (sub.Reminder24hSentAtUtc is null &&
                    bookedLeadTime >= TimeSpan.FromHours(20) &&
                    remaining <= TimeSpan.FromHours(24).Add(TimeSpan.FromMinutes(15)) &&
                    remaining > TimeSpan.FromHours(3))
                {
                    var result = await SendPayloadAsync(sub, vapid, new
                    {
                        title = $"📅 Recordatorio: Mañana tienes cita en {bizName}",
                        body = $"{svcName} el {dateEs} a las {time12h} (#{code}).",
                        url = "/index.html#reservar",
                        tag = $"booking-24h-{code}",
                        bookingCode = code,
                    }, ct);

                    if (result.Ok)
                    {
                        sub.Reminder24hSentAtUtc = nowUtc;
                        sentCount++;
                    }
                    else if (result.Gone)
                    {
                        sub.IsActive = false;
                    }
                }
            }

            await db.SaveChangesAsync(ct);
            return sentCount;
        }
        finally
        {
            _processLock.Release();
        }
    }

    private static TimeZoneInfo ResolveTimeZone(string? tzId)
    {
        if (!string.IsNullOrWhiteSpace(tzId))
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(tzId); }
            catch { /* fallback */ }
        }
        try { return TimeZoneInfo.FindSystemTimeZoneById("America/Havana"); } catch { }
        try { return TimeZoneInfo.FindSystemTimeZoneById("Eastern Standard Time"); } catch { }
        return TimeZoneInfo.Utc;
    }

    private static string FormatTime12h(TimeOnly time)
    {
        var h = time.Hour;
        var m = time.Minute;
        var suffix = h >= 12 ? "PM" : "AM";
        var h12 = h % 12;
        if (h12 == 0) h12 = 12;
        return $"{h12}:{m:00} {suffix}";
    }

    private static byte[] PadLeft32(byte[] raw)
    {
        if (raw.Length == 32) return raw;
        if (raw.Length > 32) return raw[^32..];
        var padded = new byte[32];
        Buffer.BlockCopy(raw, 0, padded, 32 - raw.Length, raw.Length);
        return padded;
    }

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
