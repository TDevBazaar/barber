using System.Text.Json;
using System.Text.RegularExpressions;
using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

[ApiController]
[Route("api/superadmin/businesses")]
[Authorize(Roles = Roles.SuperAdmin)]
public class SuperAdminController : ControllerBase
{
    private readonly AppDbContext _db;

    public SuperAdminController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<ActionResult<List<SuperAdminBusinessSummaryDto>>> ListBusinesses()
    {
        var businesses = await _db.Businesses
            .AsNoTracking()
            .OrderByDescending(b => b.CreatedAtUtc)
            .Select(b => new SuperAdminBusinessSummaryDto(
                b.Id,
                b.Slug,
                b.Name,
                b.BusinessType,
                b.Currency,
                b.Phone,
                b.Users.Where(u => u.Role == Roles.Owner).Select(u => u.Email).FirstOrDefault(),
                b.IsActive,
                b.StaffMembers.Count(s => s.IsActive),
                b.Services.Count(s => s.IsActive),
                b.Bookings.Count(),
                b.AllowedOriginsCsv,
                b.CreatedAtUtc
            ))
            .ToListAsync();

        return Ok(businesses);
    }

    [HttpPost]
    public async Task<IActionResult> CreateBusiness([FromBody] CreateBusinessTenantRequest req)
    {
        var slug = Regex.Replace((req.Slug ?? string.Empty).Trim().ToLowerInvariant(), @"[^a-z0-9\-]", "");
        var email = (req.OwnerEmail ?? string.Empty).Trim().ToLowerInvariant();

        if (string.IsNullOrWhiteSpace(slug) || slug.Length < 3)
            return BadRequest(new { error = "El slug debe tener al menos 3 caracteres (letras minúsculas, números o guiones)." });

        if (string.IsNullOrWhiteSpace(req.Name))
            return BadRequest(new { error = "El nombre del negocio es obligatorio." });

        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
            return BadRequest(new { error = "Ingresa un correo válido para el dueño del negocio." });

        if (string.IsNullOrWhiteSpace(req.OwnerPassword) || req.OwnerPassword.Length < 6)
            return BadRequest(new { error = "La contraseña inicial del dueño debe tener al menos 6 caracteres." });

        if (await _db.Businesses.AnyAsync(b => b.Slug == slug))
            return Conflict(new { error = $"Ya existe un negocio con el slug '{slug}'." });

        if (await _db.Users.AnyAsync(u => u.Email == email))
            return Conflict(new { error = $"Ya existe un usuario registrado con el correo '{email}'." });

        var business = new Business
        {
            Slug = slug,
            Name = req.Name.Trim(),
            BusinessType = string.IsNullOrWhiteSpace(req.BusinessType) ? "general" : req.BusinessType.Trim().ToLowerInvariant(),
            Tagline = (req.Tagline ?? string.Empty).Trim(),
            Address = (req.Address ?? string.Empty).Trim(),
            AddressDetails = (req.AddressDetails ?? string.Empty).Trim(),
            Phone = (req.Phone ?? string.Empty).Trim(),
            WhatsappNumber = new string((req.WhatsappNumber ?? req.Phone ?? string.Empty).Where(char.IsDigit).ToArray()),
            Currency = string.IsNullOrWhiteSpace(req.Currency) ? "CUP" : req.Currency.Trim().ToUpperInvariant(),
            StaffLabelSingular = string.IsNullOrWhiteSpace(req.StaffLabelSingular) ? "Especialista" : req.StaffLabelSingular.Trim(),
            StaffLabelPlural = string.IsNullOrWhiteSpace(req.StaffLabelPlural) ? "Especialistas" : req.StaffLabelPlural.Trim(),
            AllowedOriginsCsv = string.IsNullOrWhiteSpace(req.AllowedOriginsCsv) ? "*" : req.AllowedOriginsCsv.Trim(),
            IsActive = true,
        };

        var hasher = new PasswordHasher<User>();
        var owner = new User
        {
            BusinessId = business.Id,
            Email = email,
            FullName = string.IsNullOrWhiteSpace(req.OwnerFullName) ? $"Dueño {business.Name}" : req.OwnerFullName.Trim(),
            Role = Roles.Owner,
            IsActive = true,
        };
        owner.PasswordHash = hasher.HashPassword(owner, req.OwnerPassword);

        var initialStaff = new StaffMember
        {
            BusinessId = business.Id,
            Name = string.IsNullOrWhiteSpace(req.InitialStaffName) ? $"{business.StaffLabelSingular} Principal" : req.InitialStaffName.Trim(),
            Specialty = "Atención general",
            IsActive = true,
            SortOrder = 1,
            UseBusinessSchedule = true,
        };

        // Servicio base editable para que el nuevo negocio arranque funcional desde el minuto 1
        var starterService = new ServiceItem
        {
            BusinessId = business.Id,
            Name = "Servicio Principal",
            BadgeText = "01 · ESTÁNDAR",
            Description = "Servicio inicial editable desde el panel de administración.",
            FeaturesJson = JsonSerializer.Serialize(new[] { "Atención personalizada con cita previa" }),
            Price = 500,
            DurationMinutes = 45,
            IsFeatured = true,
            IsExtra = false,
            AllowExtraAddons = false,
            SortOrder = 1,
            IsActive = true,
        };

        _db.Businesses.Add(business);
        _db.Users.Add(owner);
        _db.StaffMembers.Add(initialStaff);
        _db.Services.Add(starterService);

        await _db.SaveChangesAsync();

        return StatusCode(201, new SuperAdminBusinessSummaryDto(
            business.Id,
            business.Slug,
            business.Name,
            business.BusinessType,
            business.Currency,
            business.Phone,
            owner.Email,
            business.IsActive,
            1,
            1,
            0,
            business.AllowedOriginsCsv,
            business.CreatedAtUtc
        ));
    }

    [HttpPatch("{id:guid}/status")]
    public async Task<IActionResult> UpdateStatus(Guid id, [FromBody] UpdateBusinessTenantStatusRequest req)
    {
        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id);
        if (business is null) return NotFound(new { error = "Negocio no encontrado." });

        business.IsActive = req.IsActive;
        if (req.AllowedOriginsCsv is not null)
        {
            business.AllowedOriginsCsv = string.IsNullOrWhiteSpace(req.AllowedOriginsCsv) ? "*" : req.AllowedOriginsCsv.Trim();
        }

        await _db.SaveChangesAsync();
        return Ok(new { business.Id, business.Slug, business.IsActive, business.AllowedOriginsCsv });
    }
}
