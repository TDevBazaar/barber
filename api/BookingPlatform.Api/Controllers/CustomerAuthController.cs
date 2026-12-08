using System.Security.Claims;
using System.Text.RegularExpressions;
using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

/// <summary>
/// Cuentas opcionales de clientes finales (por negocio) y participación en campañas.
/// </summary>
[ApiController]
public class CustomerAuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly JwtTokenService _jwt;
    private readonly CampaignService _campaigns;
    private readonly CouponService _coupons;

    private static readonly char[] CodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".ToCharArray();

    public CustomerAuthController(AppDbContext db, JwtTokenService jwt, CampaignService campaigns, CouponService coupons)
    {
        _db = db;
        _jwt = jwt;
        _campaigns = campaigns;
        _coupons = coupons;
    }

    [HttpPost("api/public/{slug}/customers/register")]
    [EnableRateLimiting("publicBooking")]
    public async Task<IActionResult> Register(string slug, [FromBody] CustomerRegisterRequest req)
    {
        var business = await FindActiveBusiness(slug);
        if (business is null) return NotFound(new { error = "Negocio no encontrado o inactivo." });

        var email = (req.Email ?? string.Empty).Trim().ToLowerInvariant();
        var name = (req.FullName ?? string.Empty).Trim();
        var phone = (req.Phone ?? string.Empty).Trim();

        if (name.Length < 2) return BadRequest(new { error = "Ingresa tu nombre completo." });
        if (!Regex.IsMatch(email, @"^[^@\s]+@[^@\s]+\.[^@\s]+$")) return BadRequest(new { error = "Ingresa un correo válido." });
        if (phone.Count(char.IsDigit) < 6) return BadRequest(new { error = "Ingresa un teléfono válido." });
        if (string.IsNullOrWhiteSpace(req.Password) || req.Password.Length < 6)
            return BadRequest(new { error = "La contraseña debe tener al menos 6 caracteres." });

        if (await _db.CustomerAccounts.AnyAsync(c => c.BusinessId == business.Id && c.Email == email))
            return Conflict(new { error = "Ya existe una cuenta con ese correo. Inicia sesión." });

        var referralCode = string.IsNullOrWhiteSpace(req.ReferralCode) ? null : req.ReferralCode.Trim().ToUpperInvariant();
        var fwd = Request.Headers["X-Forwarded-For"].FirstOrDefault();
        var ip = !string.IsNullOrWhiteSpace(fwd) ? fwd.Split(',')[0].Trim() : (HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty);

        if (referralCode is not null)
        {
            // Quienes ya tienen sesión/cuenta activa en este negocio no pueden referirse a nadie
            if (this.GetCustomerIdFor(business.Id).HasValue)
                return BadRequest(new { error = "Ya tienes una cuenta creada. Los códigos de referido solo aplican para clientes nuevos al registrarse." });

            var (eligible, refError) = await _coupons.ValidateNewAccountReferralEligibilityAsync(
                businessId: business.Id,
                referralCode: referralCode,
                emailRaw: email,
                phoneRaw: phone,
                displayName: name,
                ipAddress: ip
            );
            if (!eligible)
                return BadRequest(new { error = refError ?? "El código de referido no es válido para este registro." });
        }

        var customer = new CustomerAccount
        {
            BusinessId = business.Id,
            FullName = name,
            Email = email,
            Phone = phone,
            ReferralCode = await GenerateUniqueReferralCode(business),
        };
        customer.PasswordHash = new PasswordHasher<CustomerAccount>().HashPassword(customer, req.Password);

        _db.CustomerAccounts.Add(customer);
        await _db.SaveChangesAsync();

        // Si se registró como cliente nuevo con código de referido válido, emitir cupón automático a ambos
        CustomerCouponDto? welcomeCoupon = null;
        if (referralCode is not null)
        {
            var (_, _, referredCoupon, _) = await _coupons.TryIssueReferralCouponsAsync(
                business: business,
                referralCode: referralCode,
                referredCustomer: customer,
                referredPhoneRaw: phone,
                referredDisplayName: name,
                source: "register",
                relatedBookingId: null,
                ipAddress: ip
            );
            welcomeCoupon = referredCoupon;
        }

        var (token, exp) = _jwt.GenerateCustomerToken(customer, business);
        return StatusCode(201, new CustomerAuthResponse(token, exp, ToProfile(customer), welcomeCoupon));
    }

    [HttpPost("api/public/{slug}/customers/login")]
    [EnableRateLimiting("publicBooking")]
    public async Task<IActionResult> Login(string slug, [FromBody] CustomerLoginRequest req)
    {
        var business = await FindActiveBusiness(slug);
        if (business is null) return NotFound(new { error = "Negocio no encontrado o inactivo." });

        var email = (req.Email ?? string.Empty).Trim().ToLowerInvariant();
        var customer = await _db.CustomerAccounts
            .FirstOrDefaultAsync(c => c.BusinessId == business.Id && c.Email == email);

        if (customer is null || !customer.IsActive || string.IsNullOrEmpty(req.Password))
            return Unauthorized(new { error = "Correo o contraseña incorrectos." });

        var result = new PasswordHasher<CustomerAccount>().VerifyHashedPassword(customer, customer.PasswordHash, req.Password);
        if (result == PasswordVerificationResult.Failed)
            return Unauthorized(new { error = "Correo o contraseña incorrectos." });

        var (token, exp) = _jwt.GenerateCustomerToken(customer, business);
        return Ok(new CustomerAuthResponse(token, exp, ToProfile(customer)));
    }

    [Authorize(Roles = JwtTokenService.CustomerRole)]
    [HttpGet("api/customer/me")]
    public async Task<IActionResult> Me()
    {
        var (customer, business) = await GetCurrentCustomer();
        if (customer is null || business is null) return Unauthorized(new { error = "Sesión no válida." });

        var bookings = await _db.Bookings.AsNoTracking()
            .Where(b => b.BusinessId == business.Id && b.CustomerAccountId == customer.Id)
            .OrderByDescending(b => b.Date)
            .ThenByDescending(b => b.StartTime)
            .Take(30)
            .ToListAsync();

        // Evaluar si el cliente alcanzó hitos de la Tarjeta de 10 Cortes y asegurar sus cupones QR
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
        await _campaigns.EvaluateLoyaltyForCustomerAsync(business, customer.Id, null, ip);

        var campaigns = await _campaigns.GetPublicCampaignsAsync(business, customer.Id);
        var coupons = await _coupons.GetCustomerWalletAsync(business.Id, customer.Id);
        // Renovación deslizante (365 días): mientras el cliente use la app, su sesión nunca caduca hasta cerrar sesión
        var (refreshedToken, refreshedExp) = _jwt.GenerateCustomerToken(customer, business);

        return Ok(new CustomerMeResponse(
            ToProfile(customer),
            bookings.Select(b => new CustomerBookingDto(
                b.Id,
                b.Code,
                ScheduleHelpers.FormatDate(b.Date),
                ScheduleHelpers.FormatTime(b.StartTime),
                b.ServiceNameSnapshot,
                b.TotalPrice,
                b.Currency,
                b.StaffNameSnapshot,
                b.Status
            )).ToList(),
            campaigns,
            coupons,
            refreshedToken,
            refreshedExp
        ));
    }

    [Authorize(Roles = JwtTokenService.CustomerRole)]
    [HttpGet("api/customer/coupons")]
    public async Task<IActionResult> MyCoupons()
    {
        var (customer, business) = await GetCurrentCustomer();
        if (customer is null || business is null) return Unauthorized(new { error = "Sesión no válida." });

        var coupons = await _coupons.GetCustomerWalletAsync(business.Id, customer.Id);
        return Ok(new { coupons });
    }

    [Authorize(Roles = JwtTokenService.CustomerRole)]
    [HttpPost("api/customer/campaigns/{campaignId:guid}/enroll")]
    public async Task<IActionResult> Enroll(Guid campaignId)
    {
        var (customer, business) = await GetCurrentCustomer();
        if (customer is null || business is null) return Unauthorized(new { error = "Sesión no válida." });

        var campaign = await _db.Campaigns.FirstOrDefaultAsync(c => c.Id == campaignId && c.BusinessId == business.Id);
        if (campaign is null) return NotFound(new { error = "Campaña no encontrada." });

        var today = CampaignService.Today(business);
        var status = CampaignService.GetStatus(campaign, today);
        if (status is "ended" or "paused")
            return Conflict(new { error = "Esta campaña ya no acepta participantes." });

        var exists = await _db.CampaignEnrollments.AnyAsync(e => e.CampaignId == campaign.Id && e.CustomerAccountId == customer.Id);
        if (!exists)
        {
            _db.CampaignEnrollments.Add(new CampaignEnrollment
            {
                BusinessId = business.Id,
                CampaignId = campaign.Id,
                CustomerAccountId = customer.Id,
            });
            await _db.SaveChangesAsync();
        }

        var dto = await _campaigns.ToPublicDtoAsync(campaign, today, customer.Id);
        return Ok(new { campaign = dto });
    }

    // ---------------- helpers ----------------
    private async Task<Business?> FindActiveBusiness(string slug)
    {
        var clean = (slug ?? string.Empty).Trim().ToLowerInvariant();
        return await _db.Businesses.FirstOrDefaultAsync(b => b.Slug == clean && b.IsActive);
    }

    private async Task<(CustomerAccount? Customer, Business? Business)> GetCurrentCustomer()
    {
        var custClaim = User.FindFirstValue("customer_id");
        var bizClaim = User.FindFirstValue("business_id");
        if (!Guid.TryParse(custClaim, out var custId) || !Guid.TryParse(bizClaim, out var bizId))
            return (null, null);

        var customer = await _db.CustomerAccounts.FirstOrDefaultAsync(c => c.Id == custId && c.BusinessId == bizId && c.IsActive);
        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == bizId && b.IsActive);
        return (customer, business);
    }

    private async Task<string> GenerateUniqueReferralCode(Business business)
    {
        var prefix = new string(business.Slug.Where(char.IsLetterOrDigit).Take(4).ToArray()).ToUpperInvariant();
        if (string.IsNullOrEmpty(prefix)) prefix = "REF";

        for (var attempt = 0; attempt < 20; attempt++)
        {
            var suffix = new string(Enumerable.Range(0, 4).Select(_ => CodeAlphabet[Random.Shared.Next(CodeAlphabet.Length)]).ToArray());
            var code = $"{prefix}-{suffix}";
            if (!await _db.CustomerAccounts.AnyAsync(c => c.BusinessId == business.Id && c.ReferralCode == code))
                return code;
        }
        return $"{prefix}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
    }

    private static CustomerProfileDto ToProfile(CustomerAccount c) =>
        new(c.Id, c.FullName, c.Email, c.Phone, c.ReferralCode, c.CreatedAtUtc);
}
