using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using BookingPlatform.Api.Entities;
using Microsoft.IdentityModel.Tokens;

namespace BookingPlatform.Api.Services;

public class JwtTokenService
{
    private readonly IConfiguration _config;

    public JwtTokenService(IConfiguration config)
    {
        _config = config;
    }

    public (string Token, DateTime ExpiresAtUtc) GenerateToken(User user, Business? business)
    {
        var secret = _config["Jwt:SecretKey"] ?? throw new InvalidOperationException("Jwt:SecretKey no está configurada.");
        var issuer = _config["Jwt:Issuer"] ?? "BookingPlatform.Api";
        var audience = _config["Jwt:Audience"] ?? "BookingPlatform.Clients";
        var expireHours = int.TryParse(_config["Jwt:ExpireHours"], out var h) ? h : 24;

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.FullName),
            new(ClaimTypes.Role, user.Role),
        };

        if (user.BusinessId.HasValue)
        {
            claims.Add(new Claim("business_id", user.BusinessId.Value.ToString()));
        }
        if (business is not null)
        {
            claims.Add(new Claim("business_slug", business.Slug));
        }

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var expires = DateTime.UtcNow.AddHours(expireHours);

        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            expires: expires,
            signingCredentials: creds
        );

        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }

    /// <summary>
    /// Token para clientes finales con cuenta (rol Customer). No tiene acceso a /api/admin/*.
    /// </summary>
    public (string Token, DateTime ExpiresAtUtc) GenerateCustomerToken(CustomerAccount customer, Business business)
    {
        var secret = _config["Jwt:SecretKey"] ?? throw new InvalidOperationException("Jwt:SecretKey no está configurada.");
        var issuer = _config["Jwt:Issuer"] ?? "BookingPlatform.Api";
        var audience = _config["Jwt:Audience"] ?? "BookingPlatform.Clients";

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, customer.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, customer.Email),
            new(ClaimTypes.NameIdentifier, customer.Id.ToString()),
            new(ClaimTypes.Name, customer.FullName),
            new(ClaimTypes.Role, CustomerRole),
            new("customer_id", customer.Id.ToString()),
            new("business_id", business.Id.ToString()),
            new("business_slug", business.Slug),
        };

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var customerExpireDays = int.TryParse(_config["Jwt:CustomerExpireDays"], out var d) ? Math.Clamp(d, 30, 3650) : 365;
        var expires = DateTime.UtcNow.AddDays(customerExpireDays);

        var token = new JwtSecurityToken(issuer, audience, claims, expires: expires, signingCredentials: creds);
        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }

    public const string CustomerRole = "Customer";
}
