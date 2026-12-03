using System.Text.Json;
using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

[ApiController]
[Route("api/admin/services")]
[Authorize(Roles = $"{Roles.Owner},{Roles.SuperAdmin}")]
public class AdminServicesController : ControllerBase
{
    private readonly AppDbContext _db;

    public AdminServicesController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<ActionResult<List<AdminServiceDto>>> List()
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var list = await _db.Services
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId.Value)
            .OrderBy(s => s.SortOrder)
            .ThenBy(s => s.Name)
            .ToListAsync();

        return Ok(list.Select(ScheduleHelpers.ToAdminServiceDto).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<AdminServiceDto>> Create([FromBody] UpsertServiceRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });
        if (string.IsNullOrWhiteSpace(req.Name)) return BadRequest(new { error = "El nombre del servicio es obligatorio." });
        if (req.Price < 0) return BadRequest(new { error = "El precio no puede ser negativo." });

        var cleanFeatures = (req.Features ?? Array.Empty<string>())
            .Select(f => f.Trim())
            .Where(f => !string.IsNullOrWhiteSpace(f))
            .ToArray();

        var entity = new ServiceItem
        {
            BusinessId = businessId.Value,
            Name = req.Name.Trim(),
            BadgeText = (req.BadgeText ?? string.Empty).Trim(),
            Description = (req.Description ?? string.Empty).Trim(),
            FeaturesJson = JsonSerializer.Serialize(cleanFeatures),
            Price = req.Price,
            DurationMinutes = Math.Clamp(req.DurationMinutes, 5, 480),
            IsFeatured = req.IsFeatured,
            IsExtra = req.IsExtra,
            AllowExtraAddons = req.AllowExtraAddons,
            SortOrder = req.SortOrder,
            IsActive = req.IsActive,
        };

        _db.Services.Add(entity);
        await _db.SaveChangesAsync();

        return StatusCode(201, ScheduleHelpers.ToAdminServiceDto(entity));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<AdminServiceDto>> Update(Guid id, [FromBody] UpsertServiceRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var entity = await _db.Services.FirstOrDefaultAsync(s => s.Id == id && s.BusinessId == businessId.Value);
        if (entity is null) return NotFound(new { error = "Servicio no encontrado." });
        if (string.IsNullOrWhiteSpace(req.Name)) return BadRequest(new { error = "El nombre del servicio es obligatorio." });
        if (req.Price < 0) return BadRequest(new { error = "El precio no puede ser negativo." });

        var cleanFeatures = (req.Features ?? Array.Empty<string>())
            .Select(f => f.Trim())
            .Where(f => !string.IsNullOrWhiteSpace(f))
            .ToArray();

        entity.Name = req.Name.Trim();
        entity.BadgeText = (req.BadgeText ?? string.Empty).Trim();
        entity.Description = (req.Description ?? string.Empty).Trim();
        entity.FeaturesJson = JsonSerializer.Serialize(cleanFeatures);
        entity.Price = req.Price;
        entity.DurationMinutes = Math.Clamp(req.DurationMinutes, 5, 480);
        entity.IsFeatured = req.IsFeatured;
        entity.IsExtra = req.IsExtra;
        entity.AllowExtraAddons = req.AllowExtraAddons;
        entity.SortOrder = req.SortOrder;
        entity.IsActive = req.IsActive;

        await _db.SaveChangesAsync();
        return Ok(ScheduleHelpers.ToAdminServiceDto(entity));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var entity = await _db.Services.FirstOrDefaultAsync(s => s.Id == id && s.BusinessId == businessId.Value);
        if (entity is null) return NotFound(new { error = "Servicio no encontrado." });

        await _db.Bookings
            .Where(b => b.ServiceItemId == id)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.ServiceItemId, (Guid?)null));

        _db.Services.Remove(entity);
        await _db.SaveChangesAsync();
        return Ok(new { deleted = true, id });
    }
}
