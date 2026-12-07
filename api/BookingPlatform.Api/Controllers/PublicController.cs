using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

[ApiController]
[Route("api/public/{slug}")]
public class PublicController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly BookingService _bookingService;
    private readonly CampaignService _campaigns;
    private readonly CouponService _coupons;

    public PublicController(AppDbContext db, BookingService bookingService, CampaignService campaigns, CouponService coupons)
    {
        _db = db;
        _bookingService = bookingService;
        _campaigns = campaigns;
        _coupons = coupons;
    }

    [HttpGet("bootstrap")]
    public async Task<ActionResult<PublicBootstrapResponse>> Bootstrap(string slug)
    {
        var cleanSlug = slug.Trim().ToLowerInvariant();
        var business = await _db.Businesses
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Slug == cleanSlug && b.IsActive);

        if (business is null)
            return NotFound(new { error = "Negocio no encontrado o inactivo." });

        var services = await _db.Services
            .AsNoTracking()
            .Where(s => s.BusinessId == business.Id && s.IsActive)
            .OrderBy(s => s.SortOrder)
            .ThenBy(s => s.Name)
            .ToListAsync();

        var staff = await _db.StaffMembers
            .AsNoTracking()
            .Where(s => s.BusinessId == business.Id && s.IsActive)
            .OrderBy(s => s.SortOrder)
            .ThenBy(s => s.Name)
            .ToListAsync();

        // Ventana de fechas activas (desde hoy hasta MaxDaysAhead)
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-5)); // margen seguro para zonas occidentales
        var maxDate = today.AddDays(Math.Max(business.MaxDaysAhead, 30) + 2);

        var bookings = await _db.Bookings
            .AsNoTracking()
            .Where(b => b.BusinessId == business.Id
                        && b.Status != BookingStatuses.Cancelled
                        && b.Date >= today
                        && b.Date <= maxDate)
            .Select(b => new { b.StaffMemberId, b.Date, b.StartTime })
            .ToListAsync();

        var blocks = await _db.ScheduleBlocks
            .AsNoTracking()
            .Where(bl => bl.BusinessId == business.Id
                         && bl.Date >= today
                         && bl.Date <= maxDate)
            .ToListAsync();

        var busyByStaffAndDate = new Dictionary<string, Dictionary<string, List<string>>>();
        var closedDates = new HashSet<string>();
        var closedDatesByStaff = new Dictionary<string, List<string>>();

        void AddBusy(Guid staffId, DateOnly date, TimeOnly time)
        {
            var sKey = staffId.ToString();
            var dKey = ScheduleHelpers.FormatDate(date);
            var tVal = ScheduleHelpers.FormatTime(time);

            if (!busyByStaffAndDate.TryGetValue(sKey, out var dateMap))
            {
                dateMap = new Dictionary<string, List<string>>();
                busyByStaffAndDate[sKey] = dateMap;
            }
            if (!dateMap.TryGetValue(dKey, out var times))
            {
                times = new List<string>();
                dateMap[dKey] = times;
            }
            if (!times.Contains(tVal))
            {
                times.Add(tVal);
            }
        }

        foreach (var b in bookings)
        {
            AddBusy(b.StaffMemberId, b.Date, b.StartTime);
        }

        foreach (var bl in blocks)
        {
            var dKey = ScheduleHelpers.FormatDate(bl.Date);
            if (bl.StaffMemberId is null)
            {
                if (bl.StartTime is null)
                {
                    closedDates.Add(dKey);
                }
                else
                {
                    foreach (var st in staff)
                    {
                        AddBusy(st.Id, bl.Date, bl.StartTime.Value);
                    }
                }
            }
            else
            {
                if (bl.StartTime is null)
                {
                    var sKey = bl.StaffMemberId.Value.ToString();
                    if (!closedDatesByStaff.TryGetValue(sKey, out var list))
                    {
                        list = new List<string>();
                        closedDatesByStaff[sKey] = list;
                    }
                    if (!list.Contains(dKey)) list.Add(dKey);
                }
                else
                {
                    AddBusy(bl.StaffMemberId.Value, bl.Date, bl.StartTime.Value);
                }
            }
        }

        var customerId = this.GetCustomerIdFor(business.Id);
        var campaigns = await _campaigns.GetPublicCampaignsAsync(business, customerId);
        var couponSettings = await _coupons.GetOrCreateSettingsAsync(business.Id);

        return Ok(new PublicBootstrapResponse(
            ScheduleHelpers.ToPublicDto(business),
            services.Select(ScheduleHelpers.ToPublicServiceDto).ToList(),
            staff.Select(s => ScheduleHelpers.ToPublicStaffDto(business, s)).ToList(),
            busyByStaffAndDate,
            closedDates.OrderBy(d => d).ToList(),
            closedDatesByStaff,
            campaigns,
            new PublicCouponPromoDto(
                couponSettings.ReferralCouponsEnabled,
                couponSettings.ReferrerDiscountPercent,
                couponSettings.ReferredDiscountPercent
            )
        ));
    }

    [HttpGet("campaigns")]
    public async Task<IActionResult> Campaigns(string slug)
    {
        var cleanSlug = slug.Trim().ToLowerInvariant();
        var business = await _db.Businesses
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Slug == cleanSlug && b.IsActive);
        if (business is null)
            return NotFound(new { error = "Negocio no encontrado o inactivo." });

        var customerId = this.GetCustomerIdFor(business.Id);
        var campaigns = await _campaigns.GetPublicCampaignsAsync(business, customerId);
        return Ok(campaigns);
    }

    [HttpPost("bookings")]
    [EnableRateLimiting("publicBooking")]
    public async Task<IActionResult> CreateBooking(string slug, [FromBody] CreatePublicBookingRequest request)
    {
        var cleanSlug = slug.Trim().ToLowerInvariant();
        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Slug == cleanSlug && b.IsActive);
        if (business is null)
            return NotFound(new { code = "BUSINESS_NOT_FOUND", error = "Negocio no encontrado o inactivo." });

        var customerId = this.GetCustomerIdFor(business.Id);

        var result = await _bookingService.CreateAsync(
            business,
            request.ServiceId,
            request.ExtraServiceIds,
            request.StaffMemberId,
            request.Date,
            request.StartTime,
            request.ClientName,
            request.ClientPhone,
            request.Notes,
            isAdmin: false,
            initialStatus: null,
            customerAccountId: customerId,
            referralCode: request.ReferralCode
        );

        if (!result.Ok)
            return StatusCode(result.StatusCode, new
            {
                code = result.Code,
                error = result.Error,
                existingBooking = result.Booking,
            });

        // Si la reserva incluye código de referido, acreditar automáticamente cupones (anti-duplicado)
        CustomerCouponDto? earnedCoupon = null;
        if (result.Booking is not null && !string.IsNullOrWhiteSpace(request.ReferralCode))
        {
            CustomerAccount? linkedCustomer = null;
            if (customerId.HasValue)
            {
                linkedCustomer = await _db.CustomerAccounts
                    .FirstOrDefaultAsync(c => c.Id == customerId.Value && c.BusinessId == business.Id && c.IsActive);
            }
            var fwd = Request.Headers["X-Forwarded-For"].FirstOrDefault();
            var ip = !string.IsNullOrWhiteSpace(fwd) ? fwd.Split(',')[0].Trim() : (HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty);

            var (_, _, referredCoupon, _) = await _coupons.TryIssueReferralCouponsAsync(
                business: business,
                referralCode: request.ReferralCode,
                referredCustomer: linkedCustomer,
                referredPhoneRaw: result.Booking.ClientPhone,
                referredDisplayName: result.Booking.ClientName,
                source: "booking",
                relatedBookingId: result.Booking.Id,
                ipAddress: ip
            );
            earnedCoupon = referredCoupon;
        }

        return StatusCode(201, new { booking = result.Booking, earnedCoupon });
    }

    /// <summary>
    /// Permite a la web cliente consultar el estado de su cita guardada localmente
    /// (ej. para desbloquear nuevas reservas si el dueño la canceló) sin exponer PII.
    /// </summary>
    [HttpGet("bookings/{code}")]
    public async Task<IActionResult> GetBookingStatus(string slug, string code)
    {
        var cleanSlug = slug.Trim().ToLowerInvariant();
        var cleanCode = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(cleanCode))
            return BadRequest(new { error = "Código inválido." });

        var business = await _db.Businesses
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Slug == cleanSlug && b.IsActive);
        if (business is null)
            return NotFound(new { error = "Negocio no encontrado." });

        var booking = await _db.Bookings
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.BusinessId == business.Id && b.Code == cleanCode);

        if (booking is null)
            return NotFound(new { exists = false });

        return Ok(new
        {
            exists = true,
            code = booking.Code,
            date = ScheduleHelpers.FormatDate(booking.Date),
            startTime = ScheduleHelpers.FormatTime(booking.StartTime),
            status = booking.Status,
            serviceName = booking.ServiceNameSnapshot,
            staffName = booking.StaffNameSnapshot,
            totalPrice = booking.TotalPrice,
            currency = booking.Currency,
        });
    }

    public record CancelPublicBookingRequest(string? ClientPhone = null, string? Reason = null);

    /// <summary>
    /// Permite al cliente cancelar su propia cita activa en cualquier día.
    /// Si cancela el mismo día, deja constancia en la nota para que el administrador
    /// decida aplicar -1 punto de infracción en campaña (sin crear puntaje aparte).
    /// </summary>
    [HttpPost("bookings/{code}/cancel")]
    [EnableRateLimiting("publicBooking")]
    public async Task<IActionResult> CancelBooking(string slug, string code, [FromBody] CancelPublicBookingRequest? req)
    {
        var cleanSlug = slug.Trim().ToLowerInvariant();
        var cleanCode = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(cleanCode))
            return BadRequest(new { error = "Código de cita inválido." });

        var business = await _db.Businesses
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Slug == cleanSlug && b.IsActive);
        if (business is null)
            return NotFound(new { error = "Negocio no encontrado." });

        var booking = await _db.Bookings
            .FirstOrDefaultAsync(b => b.BusinessId == business.Id && b.Code == cleanCode);
        if (booking is null)
            return NotFound(new { error = "Cita no encontrada." });

        if (booking.Status == BookingStatuses.Cancelled)
            return Ok(new { ok = true, code = booking.Code, status = booking.Status, isSameDay = false, message = "Esta cita ya estaba cancelada." });

        if (booking.Status == BookingStatuses.Completed)
            return Conflict(new { error = "No puedes cancelar una cita que ya fue completada." });

        var today = CampaignService.Today(business);
        if (booking.Date < today)
            return Conflict(new { error = "No puedes cancelar una cita cuya fecha ya pasó." });

        // Verificar titularidad por cuenta autenticada o por teléfono de la reserva
        var customerId = this.GetCustomerIdFor(business.Id);
        var ownsByAccount = customerId.HasValue && booking.CustomerAccountId.HasValue && customerId.Value == booking.CustomerAccountId.Value;

        var reqDigits = NormalizeLast8Digits(req?.ClientPhone);
        var bookingDigits = NormalizeLast8Digits(booking.ClientPhone);
        var ownsByPhone = !string.IsNullOrEmpty(reqDigits) && !string.IsNullOrEmpty(bookingDigits) && reqDigits == bookingDigits;

        if (!ownsByAccount && !ownsByPhone)
            return StatusCode(403, new { error = "No se pudo verificar que esta cita te pertenece. Ingresa el mismo teléfono con el que reservaste." });

        var isSameDay = booking.Date == today;
        var cleanReason = string.IsNullOrWhiteSpace(req?.Reason) ? null : req!.Reason!.Trim();
        var tag = isSameDay
            ? "[Cancelada por cliente el mismo día · Advertencia: -1 pt de infracción]"
            : "[Cancelada por cliente con anticipación]";
        var auditLine = cleanReason is not null ? $"{tag} Motivo: {cleanReason}" : tag;

        booking.Status = BookingStatuses.Cancelled;
        var combinedNotes = string.IsNullOrWhiteSpace(booking.Notes)
            ? auditLine
            : $"{booking.Notes} | {auditLine}";
        booking.Notes = combinedNotes.Length > 500 ? combinedNotes[..500] : combinedNotes;

        // Desactivar recordatorios push asociados a esta cita cancelada
        var subs = await _db.BookingPushSubscriptions
            .Where(s => s.BookingId == booking.Id && s.IsActive)
            .ToListAsync();
        foreach (var s in subs) s.IsActive = false;

        await _db.SaveChangesAsync();

        return Ok(new
        {
            ok = true,
            code = booking.Code,
            status = booking.Status,
            isSameDay,
            infractionWarning = isSameDay,
            message = isSameDay
                ? $"Cita #{booking.Code} cancelada. Al cancelar el mismo día, el administrador puede aplicar 1 punto de infracción (-1 punto en campaña)."
                : $"Cita #{booking.Code} cancelada con anticipación y sin penalización.",
        });
    }

    private static string NormalizeLast8Digits(string? raw)
    {
        var digits = new string((raw ?? string.Empty).Where(char.IsDigit).ToArray());
        return digits.Length > 8 ? digits[^8..] : digits;
    }
}
