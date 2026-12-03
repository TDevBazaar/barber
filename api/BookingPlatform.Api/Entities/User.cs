namespace BookingPlatform.Api.Entities;

public class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid? BusinessId { get; set; }
    public Business? Business { get; set; }

    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string Role { get; set; } = Roles.Owner; // SuperAdmin | Owner
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public static class Roles
{
    public const string SuperAdmin = "SuperAdmin";
    public const string Owner = "Owner";
}
