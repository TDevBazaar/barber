using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

[ApiController]
[Authorize(Roles = $"{Roles.Owner},{Roles.SuperAdmin}")]
public class AdminCampaignsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly CampaignService _campaigns;

    public AdminCampaignsController(AppDbContext db, CampaignService campaigns)
    {
        _db = db;
        _campaigns = campaigns;
    }

    [HttpGet("api/admin/campaigns")]
    public async Task<IActionResult> List()
    {
        var business = await GetBusiness();
        if (business is null) return BadRequest(new { error = "No se especificó el negocio activo." });

        var today = CampaignService.Today(business);
        await _campaigns.EnsureFeaturedLoyaltyCampaignAsync(business);

        var campaigns = await _db.Campaigns.AsNoTracking()
            .Where(c => c.BusinessId == business.Id)
            .OrderByDescending(c => c.IsFeaturedPermanent)
            .ThenByDescending(c => c.EndDate >= today)
            .ThenBy(c => c.StartDate)
            .ToListAsync();

        var list = new List<AdminCampaignDto>();
        foreach (var c in campaigns) list.Add(await _campaigns.ToAdminDtoAsync(c, today));
        return Ok(list);
    }

    [HttpPost("api/admin/campaigns")]
    public async Task<IActionResult> Create([FromBody] UpsertCampaignRequest req)
    {
        var business = await GetBusiness();
        if (business is null) return BadRequest(new { error = "No se especificó el negocio activo." });

        var entity = new Campaign { BusinessId = business.Id };
        var error = Apply(entity, req);
        if (error is not null) return BadRequest(new { error });

        _db.Campaigns.Add(entity);
        await _db.SaveChangesAsync();
        return StatusCode(201, await _campaigns.ToAdminDtoAsync(entity, CampaignService.Today(business)));
    }

    [HttpPut("api/admin/campaigns/featured-loyalty")]
    public async Task<IActionResult> UpdateFeaturedLoyalty([FromBody] UpdateFeaturedLoyaltyRequest req)
    {
        var business = await GetBusiness();
        if (business is null) return BadRequest(new { error = "No se especificó el negocio activo." });

        var pct = Math.Clamp(req.MidMilestonePercent, 1, 100);
        var entity = await _campaigns.EnsureFeaturedLoyaltyCampaignAsync(business);
        entity.MidMilestonePercent = pct;
        if (req.MidMilestoneValidityDays.HasValue)
            entity.MidMilestoneValidityDays = Math.Clamp(req.MidMilestoneValidityDays.Value, 0, 365);
        if (!string.IsNullOrWhiteSpace(req.Title) && req.Title.Trim().Length >= 3)
            entity.Title = req.Title.Trim();
        if (!string.IsNullOrWhiteSpace(req.Description))
            entity.Description = req.Description.Trim();
        entity.RewardTitle = $"Corte 5: {pct}% OFF · Corte 10: Corte Gratis";
        entity.IsFeaturedPermanent = true;
        entity.IsActive = true;
        entity.AutoEnroll = true;
        entity.Mode = CampaignModes.LoyaltyCard;
        entity.MetricType = CampaignMetrics.Visits;
        entity.TargetValue = 10;

        await _db.SaveChangesAsync();
        return Ok(await _campaigns.ToAdminDtoAsync(entity, CampaignService.Today(business)));
    }

    [HttpPut("api/admin/campaigns/{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpsertCampaignRequest req)
    {
        var business = await GetBusiness();
        if (business is null) return BadRequest(new { error = "No se especificó el negocio activo." });

        var entity = await _db.Campaigns.FirstOrDefaultAsync(c => c.Id == id && c.BusinessId == business.Id);
        if (entity is null) return NotFound(new { error = "Campaña no encontrada." });

        if (entity.IsFeaturedPermanent)
        {
            var pct = Math.Clamp(req.MidMilestonePercent ?? entity.MidMilestonePercent, 1, 100);
            if (req.MidMilestoneValidityDays.HasValue)
                entity.MidMilestoneValidityDays = Math.Clamp(req.MidMilestoneValidityDays.Value, 0, 365);
            if (!string.IsNullOrWhiteSpace(req.Title) && req.Title.Trim().Length >= 3)
                entity.Title = req.Title.Trim();
            if (!string.IsNullOrWhiteSpace(req.Description))
                entity.Description = req.Description.Trim();
            entity.MidMilestonePercent = pct;
            entity.RewardTitle = $"Corte 5: {pct}% OFF · Corte 10: Corte Gratis";
            entity.RewardDetails = string.IsNullOrWhiteSpace(req.RewardDetails)
                ? entity.RewardDetails
                : req.RewardDetails.Trim();
            entity.IsActive = true;
            entity.AutoEnroll = true;
            entity.Mode = CampaignModes.LoyaltyCard;
            entity.MetricType = CampaignMetrics.Visits;
            entity.TargetValue = 10;
            await _db.SaveChangesAsync();
            return Ok(await _campaigns.ToAdminDtoAsync(entity, CampaignService.Today(business)));
        }

        var error = Apply(entity, req);
        if (error is not null) return BadRequest(new { error });

        await _db.SaveChangesAsync();
        return Ok(await _campaigns.ToAdminDtoAsync(entity, CampaignService.Today(business)));
    }

    [HttpDelete("api/admin/campaigns/{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var business = await GetBusiness();
        if (business is null) return BadRequest(new { error = "No se especificó el negocio activo." });

        var entity = await _db.Campaigns.FirstOrDefaultAsync(c => c.Id == id && c.BusinessId == business.Id);
        if (entity is null) return NotFound(new { error = "Campaña no encontrada." });
        if (entity.IsFeaturedPermanent)
            return BadRequest(new { error = "La campaña destacada de 10 cortes permanece siempre activa. Puedes ajustar su % de descuento en cualquier momento." });

        _db.Campaigns.Remove(entity);
        await _db.SaveChangesAsync();
        return Ok(new { deleted = true, id });
    }

    [HttpGet("api/admin/campaigns/{id:guid}/standings")]
    public async Task<IActionResult> Standings(Guid id)
    {
        var business = await GetBusiness();
        if (business is null) return BadRequest(new { error = "No se especificó el negocio activo." });

        var campaign = await _db.Campaigns.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id && c.BusinessId == business.Id);
        if (campaign is null) return NotFound(new { error = "Campaña no encontrada." });

        var standings = await _campaigns.ComputeStandingsAsync(campaign);
        return Ok(new AdminStandingsResponse(
            await _campaigns.ToAdminDtoAsync(campaign, CampaignService.Today(business)),
            standings.Select(s => new AdminStandingRowDto(
                s.CustomerId, s.FullName, s.Email, s.Phone, s.Score, s.Rank,
                s.GoalReached, s.IsEnrolled, s.RewardClaimed, s.RewardClaimedAtUtc
            )).ToList()
        ));
    }

    [HttpPost("api/admin/campaigns/{id:guid}/bonus")]
    public async Task<IActionResult> AddBonus(Guid id, [FromBody] AddCampaignBonusRequest req)
    {
        var business = await GetBusiness();
        if (business is null) return BadRequest(new { error = "No se especificó el negocio activo." });

        var campaign = await _db.Campaigns.FirstOrDefaultAsync(c => c.Id == id && c.BusinessId == business.Id);
        if (campaign is null) return NotFound(new { error = "Campaña no encontrada." });

        var customer = await _db.CustomerAccounts.FirstOrDefaultAsync(c => c.Id == req.CustomerAccountId && c.BusinessId == business.Id);
        if (customer is null) return NotFound(new { error = "Cliente no encontrado en este negocio." });

        var amount = req.Amount ?? 1;
        if (amount == 0 || Math.Abs(amount) > 1_000_000) return BadRequest(new { error = "Cantidad no válida." });

        // Si la campaña requiere inscripción, el crédito manual también inscribe al cliente
        if (!campaign.AutoEnroll && !await _db.CampaignEnrollments.AnyAsync(e => e.CampaignId == campaign.Id && e.CustomerAccountId == customer.Id))
        {
            _db.CampaignEnrollments.Add(new CampaignEnrollment
            {
                BusinessId = business.Id,
                CampaignId = campaign.Id,
                CustomerAccountId = customer.Id,
            });
        }

        _db.CampaignBonusEvents.Add(new CampaignBonusEvent
        {
            BusinessId = business.Id,
            CampaignId = campaign.Id,
            CustomerAccountId = customer.Id,
            MetricType = campaign.MetricType,
            Amount = amount,
            Note = string.IsNullOrWhiteSpace(req.Note) ? "Crédito manual" : req.Note.Trim(),
        });

        await _db.SaveChangesAsync();

        var mintedCount = 0;
        if (campaign.Mode == CampaignModes.LoyaltyCard && amount > 0)
        {
            var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
            var minted = await _campaigns.EvaluateLoyaltyForCustomerAsync(business, customer.Id, null, ip);
            mintedCount = minted.Count;
        }

        return Ok(new { ok = true, mintedCoupons = mintedCount });
    }

    [HttpPatch("api/admin/campaigns/{id:guid}/participants/{customerId:guid}/claim")]
    public async Task<IActionResult> ToggleClaim(Guid id, Guid customerId, [FromBody] ToggleRewardRequest req)
    {
        var business = await GetBusiness();
        if (business is null) return BadRequest(new { error = "No se especificó el negocio activo." });

        var campaign = await _db.Campaigns.FirstOrDefaultAsync(c => c.Id == id && c.BusinessId == business.Id);
        if (campaign is null) return NotFound(new { error = "Campaña no encontrada." });

        var customerExists = await _db.CustomerAccounts.AnyAsync(c => c.Id == customerId && c.BusinessId == business.Id);
        if (!customerExists) return NotFound(new { error = "Cliente no encontrado." });

        var enrollment = await _db.CampaignEnrollments.FirstOrDefaultAsync(e => e.CampaignId == id && e.CustomerAccountId == customerId);
        if (enrollment is null)
        {
            enrollment = new CampaignEnrollment
            {
                BusinessId = business.Id,
                CampaignId = id,
                CustomerAccountId = customerId,
            };
            _db.CampaignEnrollments.Add(enrollment);
        }

        enrollment.RewardClaimed = req.Claimed;
        enrollment.RewardClaimedAtUtc = req.Claimed ? DateTime.UtcNow : null;
        await _db.SaveChangesAsync();

        return Ok(new { ok = true, claimed = enrollment.RewardClaimed });
    }

    [HttpGet("api/admin/customers")]
    public async Task<IActionResult> Customers()
    {
        var business = await GetBusiness();
        if (business is null) return BadRequest(new { error = "No se especificó el negocio activo." });

        var customers = await _db.CustomerAccounts.AsNoTracking()
            .Where(c => c.BusinessId == business.Id)
            .OrderBy(c => c.FullName)
            .ToListAsync();

        var visitCounts = await _db.Bookings.AsNoTracking()
            .Where(b => b.BusinessId == business.Id && b.CustomerAccountId != null && b.Status == BookingStatuses.Completed)
            .GroupBy(b => b.CustomerAccountId!.Value)
            .Select(g => new { CustomerId = g.Key, Count = g.Count() })
            .ToListAsync();
        var visitMap = visitCounts.ToDictionary(x => x.CustomerId, x => x.Count);

        return Ok(customers.Select(c => new AdminCustomerDto(
            c.Id, c.FullName, c.Email, c.Phone, c.ReferralCode,
            visitMap.TryGetValue(c.Id, out var n) ? n : 0,
            c.CreatedAtUtc
        )).ToList());
    }

    // ---------------- helpers ----------------
    private async Task<Business?> GetBusiness()
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return null;
        return await _db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessId.Value);
    }

    private static string? Apply(Campaign entity, UpsertCampaignRequest req)
    {
        var title = (req.Title ?? string.Empty).Trim();
        if (title.Length < 3) return "El título de la campaña es obligatorio.";

        var mode = (req.Mode ?? string.Empty).Trim().ToLowerInvariant();
        if (!CampaignModes.All.Contains(mode)) return "Modalidad no válida (ranking o mission).";

        var metric = (req.MetricType ?? string.Empty).Trim().ToLowerInvariant();
        if (!CampaignMetrics.All.Contains(metric)) return "Métrica no válida (visits, spend o referrals).";

        if (!DateOnly.TryParse(req.StartDate, out var start) || !DateOnly.TryParse(req.EndDate, out var end))
            return "Fechas inválidas. Usa formato YYYY-MM-DD.";
        if (end < start) return "La fecha de fin debe ser posterior o igual a la de inicio.";

        if (mode == CampaignModes.Mission && (!req.TargetValue.HasValue || req.TargetValue.Value <= 0))
            return "Las misiones necesitan una meta mayor que 0.";

        entity.Title = title;
        entity.Description = (req.Description ?? string.Empty).Trim();
        entity.Mode = mode;
        entity.MetricType = metric;
        entity.TargetValue = mode == CampaignModes.Mission ? req.TargetValue : null;
        entity.TopCount = Math.Clamp(req.TopCount ?? 3, 1, 10);
        entity.RewardTitle = (req.RewardTitle ?? string.Empty).Trim();
        entity.RewardDetails = (req.RewardDetails ?? string.Empty).Trim();
        entity.StartDate = start;
        entity.EndDate = end;
        entity.AutoEnroll = req.AutoEnroll;
        entity.IsActive = req.IsActive;
        return null;
    }
}
