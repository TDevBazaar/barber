using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly JwtTokenService _jwt;

    public AuthController(AppDbContext db, JwtTokenService jwt)
    {
        _db = db;
        _jwt = jwt;
    }

    [HttpPost("login")]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest request)
    {
        var email = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(request.Password))
            return BadRequest(new { error = "Ingresa tu correo y contraseña." });

        var user = await _db.Users
            .Include(u => u.Business)
            .FirstOrDefaultAsync(u => u.Email == email);

        if (user is null || !user.IsActive)
            return Unauthorized(new { error = "Credenciales inválidas." });

        var hasher = new PasswordHasher<User>();
        var result = hasher.VerifyHashedPassword(user, user.PasswordHash, request.Password);
        if (result == PasswordVerificationResult.Failed)
            return Unauthorized(new { error = "Credenciales inválidas." });

        if (user.Role == Roles.Owner && user.Business is not null && !user.Business.IsActive)
            return StatusCode(403, new { error = "La cuenta de este negocio se encuentra pausada. Contacta al administrador." });

        var (token, expiresAtUtc) = _jwt.GenerateToken(user, user.Business);

        return Ok(new LoginResponse(
            token,
            expiresAtUtc,
            new AuthUserDto(
                user.Id,
                user.Email,
                user.FullName,
                user.Role,
                user.BusinessId,
                user.Business?.Slug,
                user.Business?.Name
            )
        ));
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<AuthUserDto>> Me()
    {
        var userId = this.GetUserId();
        if (!userId.HasValue) return Unauthorized();

        var user = await _db.Users
            .Include(u => u.Business)
            .FirstOrDefaultAsync(u => u.Id == userId.Value && u.IsActive);

        if (user is null) return Unauthorized();

        return Ok(new AuthUserDto(
            user.Id,
            user.Email,
            user.FullName,
            user.Role,
            user.BusinessId,
            user.Business?.Slug,
            user.Business?.Name
        ));
    }
}
