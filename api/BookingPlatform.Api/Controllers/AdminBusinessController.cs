using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

[ApiController]
[Route("api/admin/business")]
[Authorize(Roles = $"{Roles.Owner},{Roles.SuperAdmin}")]
public class AdminBusinessController : ControllerBase
{
    private readonly AppDbContext _db;

    public AdminBusinessController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> Get()
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var business = await _db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessId.Value);
        if (business is null) return NotFound(new { error = "Negocio no encontrado." });

        return Ok(new
        {
            business = ScheduleHelpers.ToPublicDto(business),
            allowedOriginsCsv = business.AllowedOriginsCsv,
            isActive = business.IsActive,
        });
    }

    [HttpPut]
    public async Task<IActionResult> Update([FromBody] UpdateBusinessRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId.Value);
        if (business is null) return NotFound(new { error = "Negocio no encontrado." });

        if (string.IsNullOrWhiteSpace(req.Name))
            return BadRequest(new { error = "El nombre del negocio es obligatorio." });

        if (!ScheduleHelpers.TryParseTime(req.OpenTime, out var openTime) ||
            !ScheduleHelpers.TryParseTime(req.CloseTime, out var closeTime) ||
            closeTime <= openTime)
            return BadRequest(new { error = "La hora de cierre debe ser posterior a la hora de apertura." });

        ScheduleHelpers.TryParseTime(req.BreakStart, out var breakStart);
        ScheduleHelpers.TryParseTime(req.BreakEnd, out var breakEnd);

        business.Name = req.Name.Trim();
        business.BusinessType = string.IsNullOrWhiteSpace(req.BusinessType) ? "general" : req.BusinessType.Trim().ToLowerInvariant();
        business.Tagline = (req.Tagline ?? string.Empty).Trim();
        business.Address = (req.Address ?? string.Empty).Trim();
        business.AddressDetails = (req.AddressDetails ?? string.Empty).Trim();
        business.Phone = (req.Phone ?? string.Empty).Trim();
        business.WhatsappNumber = new string((req.WhatsappNumber ?? string.Empty).Where(char.IsDigit).ToArray());
        business.Currency = string.IsNullOrWhiteSpace(req.Currency) ? "CUP" : req.Currency.Trim().ToUpperInvariant();
        business.StaffLabelSingular = string.IsNullOrWhiteSpace(req.StaffLabelSingular) ? "Especialista" : req.StaffLabelSingular.Trim();
        business.StaffLabelPlural = string.IsNullOrWhiteSpace(req.StaffLabelPlural) ? "Especialistas" : req.StaffLabelPlural.Trim();

        business.WorkDaysCsv = ScheduleHelpers.FormatWorkDays(req.WorkDays);
        business.OpenTime = openTime;
        business.CloseTime = closeTime;
        business.BreakEnabled = req.BreakEnabled;
        if (breakStart != default) business.BreakStart = breakStart;
        if (breakEnd != default) business.BreakEnd = breakEnd;
        business.SlotIntervalMinutes = Math.Clamp(req.SlotIntervalMinutes, 10, 180);
        business.MaxDaysAhead = Math.Clamp(req.MaxDaysAhead, 1, 180);
        business.MinNoticeMinutes = Math.Clamp(req.MinNoticeMinutes, 0, 1440);

        if (req.AllowedOriginsCsv is not null)
        {
            business.AllowedOriginsCsv = string.IsNullOrWhiteSpace(req.AllowedOriginsCsv) ? "*" : req.AllowedOriginsCsv.Trim();
        }

        await _db.SaveChangesAsync();

        return Ok(new
        {
            business = ScheduleHelpers.ToPublicDto(business),
            allowedOriginsCsv = business.AllowedOriginsCsv,
            isActive = business.IsActive,
        });
    }
}
