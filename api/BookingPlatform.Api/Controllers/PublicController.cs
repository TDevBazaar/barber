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

    public PublicController(AppDbContext db, BookingService bookingService, CampaignService campaigns)
    {
        _db = db;
        _bookingService = bookingService;
        _campaigns = campaigns;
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

        return Ok(new PublicBootstrapResponse(
            ScheduleHelpers.ToPublicDto(business),
            services.Select(ScheduleHelpers.ToPublicServiceDto).ToList(),
            staff.Select(s => ScheduleHelpers.ToPublicStaffDto(business, s)).ToList(),
            busyByStaffAndDate,
            closedDates.OrderBy(d => d).ToList(),
            closedDatesByStaff,
            campaigns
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
            return StatusCode(result.StatusCode, new { code = result.Code, error = result.Error });

        return StatusCode(201, new { booking = result.Booking });
    }
}
