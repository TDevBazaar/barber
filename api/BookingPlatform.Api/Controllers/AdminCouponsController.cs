using System.Security.Claims;
using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

public record RevokeCouponRequest(string? Reason);

[ApiController]
[Route("api/admin/coupons")]
[Authorize(Roles = $"{Roles.Owner},{Roles.SuperAdmin}")]
public class AdminCouponsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly CouponService _coupons;

    public AdminCouponsController(AppDbContext db, CouponService coupons)
    {
        _db = db;
        _coupons = coupons;
    }

    [HttpGet("overview")]
    public async Task<ActionResult<AdminCouponsOverviewDto>> GetOverview()
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var dto = await _coupons.GetAdminOverviewAsync(businessId.Value);
        return Ok(dto);
    }

    [HttpPut("settings")]
    public async Task<ActionResult<CouponSettingsDto>> UpdateSettings([FromBody] UpdateCouponSettingsRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var (actorId, actorName) = GetAdminActor();
        var dto = await _coupons.UpdateSettingsAsync(businessId.Value, req, actorId, actorName, GetClientIp());
        return Ok(dto);
    }

    [HttpPost("issue")]
    public async Task<IActionResult> IssueManual([FromBody] IssueManualCouponRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId.Value);
        if (business is null) return NotFound(new { error = "Negocio no encontrado." });

        var (actorId, actorName) = GetAdminActor();
        var result = await _coupons.IssueManualCouponAsync(business, req, actorId, actorName, GetClientIp());
        if (!result.Ok) return BadRequest(new { error = result.Error });

        return StatusCode(201, new { coupon = result.Coupon });
    }

    [HttpPost("verify-qr")]
    public async Task<ActionResult<ScanCouponResultDto>> VerifyQr([FromBody] ScanCouponQrRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var (actorId, actorName) = GetAdminActor();
        var result = await _coupons.ProcessScanAsync(
            businessId.Value,
            req.QrOrCode,
            consume: false,
            isCameraScan: req.IsCameraScan,
            actorUserId: actorId,
            actorName: actorName,
            ipAddress: GetClientIp());

        return Ok(result);
    }

    [HttpPost("redeem-qr")]
    public async Task<ActionResult<ScanCouponResultDto>> RedeemQr([FromBody] ScanCouponQrRequest req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var (actorId, actorName) = GetAdminActor();
        var result = await _coupons.ProcessScanAsync(
            businessId.Value,
            req.QrOrCode,
            consume: true,
            isCameraScan: req.IsCameraScan,
            actorUserId: actorId,
            actorName: actorName,
            ipAddress: GetClientIp());

        return Ok(result);
    }

    [HttpPost("{id:guid}/revoke")]
    public async Task<IActionResult> Revoke(Guid id, [FromBody] RevokeCouponRequest? req)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var (actorId, actorName) = GetAdminActor();
        var (ok, error) = await _coupons.RevokeCouponAsync(businessId.Value, id, req?.Reason, actorId, actorName, GetClientIp());
        if (!ok) return BadRequest(new { error });

        return Ok(new { ok = true });
    }

    [HttpPatch("alerts/{movementId:guid}/ack")]
    public async Task<IActionResult> AcknowledgeAlert(Guid movementId)
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var ok = await _coupons.AcknowledgeAlertAsync(businessId.Value, movementId);
        if (!ok) return NotFound(new { error = "Alerta no encontrada." });
        return Ok(new { ok = true });
    }

    [HttpPost("alerts/ack-all")]
    public async Task<IActionResult> AcknowledgeAllAlerts()
    {
        var businessId = this.GetBusinessId();
        if (!businessId.HasValue) return BadRequest(new { error = "No se especificó el negocio activo." });

        var count = await _coupons.AcknowledgeAllAlertsAsync(businessId.Value);
        return Ok(new { ok = true, acknowledged = count });
    }

    private (Guid? UserId, string Name) GetAdminActor()
    {
        var idRaw = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        Guid.TryParse(idRaw, out var uid);
        var name = User.FindFirstValue(ClaimTypes.Name) ?? User.FindFirstValue(ClaimTypes.Email) ?? "Administrador";
        return (uid == Guid.Empty ? null : uid, name);
    }

    private string GetClientIp()
    {
        var fwd = Request.Headers["X-Forwarded-For"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(fwd)) return fwd.Split(',')[0].Trim();
        return HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
    }
}
