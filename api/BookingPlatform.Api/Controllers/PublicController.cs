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
}
