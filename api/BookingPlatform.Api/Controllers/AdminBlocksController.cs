using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

[ApiController]
[Route("api/admin/blocks")]
[Authorize(Roles = $"{Roles.Owner},{Roles.SuperAdmin}")]
public class AdminBlocksController : ControllerBase
{
    private readonly AppDbContext _db;

    public AdminBlocksController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<ActionResult<List<ScheduleBlockDto>>> List()
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var blocks = await _db.ScheduleBlocks
            .AsNoTracking()
            .Include(b => b.StaffMember)
            .Where(b => b.BusinessId == businessId.Value)
            .OrderBy(b => b.Date)
            .ThenBy(b => b.StartTime)
            .ToListAsync();

        return Ok(blocks.Select(b => new ScheduleBlockDto(
            b.Id,
            b.StaffMemberId,
            b.StaffMember?.Name,
            ScheduleHelpers.FormatDate(b.Date),
            b.StartTime.HasValue ? ScheduleHelpers.FormatTime(b.StartTime.Value) : null,
            b.Reason,
            b.CreatedAtUtc
        )).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<ScheduleBlockDto>> Create([FromBody] CreateBlockRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        if (!DateOnly.TryParse(req.Date, out var date))
            return BadRequest(new { error = "Fecha inválida." });

        TimeOnly? startTime = null;
        if (!string.IsNullOrWhiteSpace(req.StartTime))
        {
            if (!TimeOnly.TryParse(req.StartTime, out var parsedTime))
                return BadRequest(new { error = "Hora inválida." });
            startTime = parsedTime;
        }

        string? staffName = null;
        if (req.StaffMemberId.HasValue)
        {
            var staff = await _db.StaffMembers
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == req.StaffMemberId.Value && s.BusinessId == businessId.Value);
            if (staff is null)
                return NotFound(new { error = "Profesional no encontrado en este negocio." });
            staffName = staff.Name;
        }

        var duplicate = await _db.ScheduleBlocks.AnyAsync(b =>
            b.BusinessId == businessId.Value &&
            b.StaffMemberId == req.StaffMemberId &&
            b.Date == date &&
            b.StartTime == startTime);

        if (duplicate)
            return Conflict(new { error = "Ese bloqueo ya existe." });

        var entity = new ScheduleBlock
        {
            BusinessId = businessId.Value,
            StaffMemberId = req.StaffMemberId,
            Date = date,
            StartTime = startTime,
            Reason = string.IsNullOrWhiteSpace(req.Reason) ? "Bloqueo manual" : req.Reason.Trim(),
        };

        _db.ScheduleBlocks.Add(entity);
        await _db.SaveChangesAsync();

        return StatusCode(201, new ScheduleBlockDto(
            entity.Id,
            entity.StaffMemberId,
            staffName,
            ScheduleHelpers.FormatDate(entity.Date),
            entity.StartTime.HasValue ? ScheduleHelpers.FormatTime(entity.StartTime.Value) : null,
            entity.Reason,
            entity.CreatedAtUtc
        ));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var entity = await _db.ScheduleBlocks.FirstOrDefaultAsync(b => b.Id == id && b.BusinessId == businessId.Value);
        if (entity is null) return NotFound(new { error = "Bloqueo no encontrado." });

        _db.ScheduleBlocks.Remove(entity);
        await _db.SaveChangesAsync();
        return Ok(new { deleted = true, id });
    }
}
