using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

[ApiController]
[Route("api/admin/staff")]
[Authorize(Roles = $"{Roles.Owner},{Roles.SuperAdmin}")]
public class AdminStaffController : ControllerBase
{
    private readonly AppDbContext _db;

    public AdminStaffController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<ActionResult<List<AdminStaffDto>>> List()
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var business = await _db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessId.Value);
        if (business is null) return NotFound();

        var staff = await _db.StaffMembers
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId.Value)
            .OrderBy(s => s.SortOrder)
            .ThenBy(s => s.Name)
            .ToListAsync();

        return Ok(staff.Select(s => ScheduleHelpers.ToAdminStaffDto(business, s)).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<AdminStaffDto>> Create([FromBody] UpsertStaffRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });
        if (string.IsNullOrWhiteSpace(req.Name)) return BadRequest(new { error = "El nombre del profesional es obligatorio." });

        var business = await _db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessId.Value);
        if (business is null) return NotFound();

        var entity = new StaffMember
        {
            BusinessId = businessId.Value,
            Name = req.Name.Trim(),
            Specialty = (req.Specialty ?? string.Empty).Trim(),
            Bio = (req.Bio ?? string.Empty).Trim(),
            IsActive = req.IsActive,
            SortOrder = req.SortOrder,
            UseBusinessSchedule = req.UseBusinessSchedule,
        };

        ApplyCustomSchedule(entity, req);

        _db.StaffMembers.Add(entity);
        await _db.SaveChangesAsync();

        return StatusCode(201, ScheduleHelpers.ToAdminStaffDto(business, entity));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<AdminStaffDto>> Update(Guid id, [FromBody] UpsertStaffRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var business = await _db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessId.Value);
        if (business is null) return NotFound();

        var entity = await _db.StaffMembers.FirstOrDefaultAsync(s => s.Id == id && s.BusinessId == businessId.Value);
        if (entity is null) return NotFound(new { error = "Profesional no encontrado." });
        if (string.IsNullOrWhiteSpace(req.Name)) return BadRequest(new { error = "El nombre es obligatorio." });

        // Evitar dejar el negocio sin ningún profesional activo
        if (!req.IsActive && entity.IsActive)
        {
            var otherActive = await _db.StaffMembers.CountAsync(s => s.BusinessId == businessId.Value && s.IsActive && s.Id != id);
            if (otherActive == 0)
                return BadRequest(new { error = "Debe existir al menos un profesional activo en el negocio." });
        }

        entity.Name = req.Name.Trim();
        entity.Specialty = (req.Specialty ?? string.Empty).Trim();
        entity.Bio = (req.Bio ?? string.Empty).Trim();
        entity.IsActive = req.IsActive;
        entity.SortOrder = req.SortOrder;
        entity.UseBusinessSchedule = req.UseBusinessSchedule;

        ApplyCustomSchedule(entity, req);

        await _db.SaveChangesAsync();
        return Ok(ScheduleHelpers.ToAdminStaffDto(business, entity));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var entity = await _db.StaffMembers.FirstOrDefaultAsync(s => s.Id == id && s.BusinessId == businessId.Value);
        if (entity is null) return NotFound(new { error = "Profesional no encontrado." });

        var otherActive = await _db.StaffMembers.CountAsync(s => s.BusinessId == businessId.Value && s.IsActive && s.Id != id);
        if (entity.IsActive && otherActive == 0)
            return BadRequest(new { error = "No puedes eliminar al único profesional activo del negocio." });

        var hasBookings = await _db.Bookings.AnyAsync(b => b.StaffMemberId == id);
        if (hasBookings)
        {
            entity.IsActive = false;
            await _db.SaveChangesAsync();
            return Ok(new { deleted = false, deactivated = true, message = "Se desactivó porque ya tiene citas en el historial." });
        }

        var blocks = await _db.ScheduleBlocks.Where(b => b.StaffMemberId == id).ToListAsync();
        if (blocks.Count > 0) _db.ScheduleBlocks.RemoveRange(blocks);

        _db.StaffMembers.Remove(entity);
        await _db.SaveChangesAsync();
        return Ok(new { deleted = true, id });
    }

    private static void ApplyCustomSchedule(StaffMember entity, UpsertStaffRequest req)
    {
        if (req.UseBusinessSchedule)
        {
            entity.WorkDaysCsv = null;
            entity.OpenTime = null;
            entity.CloseTime = null;
            entity.BreakEnabled = null;
            entity.BreakStart = null;
            entity.BreakEnd = null;
            return;
        }

        entity.WorkDaysCsv = req.WorkDays is { Length: > 0 } ? ScheduleHelpers.FormatWorkDays(req.WorkDays) : null;
        entity.OpenTime = ScheduleHelpers.TryParseTime(req.OpenTime, out var ot) ? ot : null;
        entity.CloseTime = ScheduleHelpers.TryParseTime(req.CloseTime, out var ct) ? ct : null;
        entity.BreakEnabled = req.BreakEnabled;
        entity.BreakStart = ScheduleHelpers.TryParseTime(req.BreakStart, out var bs) ? bs : null;
        entity.BreakEnd = ScheduleHelpers.TryParseTime(req.BreakEnd, out var be) ? be : null;
    }
}
