namespace BookingPlatform.Api.DTOs;

public record LoginRequest(string Email, string Password);

public record AuthUserDto(
    Guid Id,
    string Email,
    string FullName,
    string Role,
    Guid? BusinessId,
    string? BusinessSlug,
    string? BusinessName
);

public record LoginResponse(
    string Token,
    DateTime ExpiresAtUtc,
    AuthUserDto User
);
