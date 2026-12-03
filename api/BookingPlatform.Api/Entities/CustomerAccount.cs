namespace BookingPlatform.Api.Entities;

/// <summary>
/// Cuenta opcional de cliente final, aislada por negocio (un mismo correo puede
/// registrarse en distintos negocios de la plataforma sin colisión).
/// </summary>
public class CustomerAccount
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;

    // Código personal para que sus acompañantes lo usen al reservar
    public string ReferralCode { get; set; } = string.Empty;

    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
