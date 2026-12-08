using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

[ApiController]
[Route("api/admin/bookings")]
[Authorize(Roles = $"{Roles.Owner},{Roles.SuperAdmin}")]
public class AdminBookingsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly BookingService _bookingService;
    private readonly CampaignService _campaigns;
    private readonly CouponService _coupons;

    public AdminBookingsController(AppDbContext db, BookingService bookingService, CampaignService campaigns, CouponService coupons)
    {
        _db = db;
        _bookingService = bookingService;
        _campaigns = campaigns;
        _coupons = coupons;
    }

    [HttpGet]
    public async Task<ActionResult<List<BookingDto>>> List(
        [FromQuery] string? from,
        [FromQuery] string? to,
        [FromQuery] string? status,
        [FromQuery] Guid? staffId)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var query = _db.Bookings
            .AsNoTracking()
            .Where(b => b.BusinessId == businessId.Value);

        if (DateOnly.TryParse(from, out var fromDate))
            query = query.Where(b => b.Date >= fromDate);

        if (DateOnly.TryParse(to, out var toDate))
            query = query.Where(b => b.Date <= toDate);

        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(b => b.Status == status.Trim().ToLowerInvariant());

        if (staffId.HasValue)
            query = query.Where(b => b.StaffMemberId == staffId.Value);

        var list = await query
            .OrderBy(b => b.Date)
            .ThenBy(b => b.StartTime)
            .ToListAsync();

        return Ok(list.Select(ScheduleHelpers.ToBookingDto).ToList());
    }

    [HttpPost]
    public async Task<IActionResult> CreateManual([FromBody] CreateManualBookingRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId.Value);
        if (business is null) return NotFound(new { error = "Negocio no encontrado." });

        var result = await _bookingService.CreateAsync(
            business,
            req.ServiceId,
            req.ExtraServiceIds,
            req.StaffMemberId,
            req.Date,
            req.StartTime,
            req.ClientName,
            req.ClientPhone,
            req.Notes,
            isAdmin: true,
            initialStatus: req.Status
        );

        if (!result.Ok)
            return StatusCode(result.StatusCode, new { code = result.Code, error = result.Error });

        // Si el admin crea la cita directamente como Completada, desbloquear cupón pendiente del invitador (referido)
        if (result.Booking is not null && result.Booking.Status == BookingStatuses.Completed)
        {
            var createdEntity = await _db.Bookings.AsNoTracking()
                .FirstOrDefaultAsync(b => b.Id == result.Booking.Id && b.BusinessId == business.Id);
            if (createdEntity is not null)
            {
                var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
                await _coupons.TryUnlockInviterReferralCouponOnCompletedBookingAsync(business, createdEntity, ip);
            }
        }

        return StatusCode(201, result.Booking);
    }

    [HttpPatch("{id:guid}/status")]
    public async Task<ActionResult<BookingDto>> UpdateStatus(Guid id, [FromBody] UpdateBookingStatusRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var nextStatus = (req.Status ?? string.Empty).Trim().ToLowerInvariant();
        if (!BookingStatuses.All.Contains(nextStatus))
            return BadRequest(new { error = "Estado no válido." });

        var booking = await _db.Bookings.FirstOrDefaultAsync(b => b.Id == id && b.BusinessId == businessId.Value);
        if (booking is null) return NotFound(new { error = "Cita no encontrada." });

        booking.Status = nextStatus;
        if (nextStatus == BookingStatuses.Cancelled || nextStatus == BookingStatuses.Completed)
        {
            var subs = await _db.BookingPushSubscriptions
                .Where(s => s.BookingId == booking.Id && s.IsActive)
                .ToListAsync();
            foreach (var s in subs) s.IsActive = false;
        }
        await _db.SaveChangesAsync();

        // Al completar una cita:
        // 1) Evaluar hitos de la Tarjeta de 10 Cortes (Corte #5 y Corte #10)
        // 2) Desbloquear el cupón pendiente de quien invitó al referido (si es su primera cita completada)
        if (nextStatus == BookingStatuses.Completed)
        {
            var business = await _db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessId.Value);
            if (business is not null)
            {
                var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
                if (booking.CustomerAccountId.HasValue)
                {
                    await _campaigns.EvaluateLoyaltyForCustomerAsync(business, booking.CustomerAccountId.Value, booking.Id, ip);
                }
                await _coupons.TryUnlockInviterReferralCouponOnCompletedBookingAsync(business, booking, ip);
            }
        }

        return Ok(ScheduleHelpers.ToBookingDto(booking));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var booking = await _db.Bookings.FirstOrDefaultAsync(b => b.Id == id && b.BusinessId == businessId.Value);
        if (booking is null) return NotFound(new { error = "Cita no encontrada." });

        var subs = await _db.BookingPushSubscriptions.Where(s => s.BookingId == booking.Id).ToListAsync();
        if (subs.Count > 0) _db.BookingPushSubscriptions.RemoveRange(subs);

        _db.Bookings.Remove(booking);
        await _db.SaveChangesAsync();
        return Ok(new { deleted = true, id });
    }
}
