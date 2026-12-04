namespace BookingPlatform.Api.Entities;

/// <summary>
/// Par de claves VAPID (EC P-256) persistido en base de datos para Web Push.
/// Permite mantener las suscripciones móviles válidas entre reinicios y despliegues.
/// </summary>
public class PushVapidConfig
{
    public int Id { get; set; } = 1;
    public string PublicKey { get; set; } = string.Empty;
    public string PrivateKey { get; set; } = string.Empty;
    public string Subject { get; set; } = "mailto:notificaciones@gestionbiss.somee.com";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Suscripción Web Push de un dispositivo móvil/navegador asociada a una cita específica,
/// con marcas de envío idempotentes para los recordatorios de 1 día, 2 horas y 30 minutos antes.
/// </summary>
public class BookingPushSubscription
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Guid BookingId { get; set; }
    public string BookingCode { get; set; } = string.Empty;

    public string Endpoint { get; set; } = string.Empty;
    public string P256dh { get; set; } = string.Empty;
    public string Auth { get; set; } = string.Empty;

    public bool IsActive { get; set; } = true;
    public DateTime? Reminder24hSentAtUtc { get; set; }
    public DateTime? Reminder2hSentAtUtc { get; set; }
    public DateTime? Reminder30mSentAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public Business? Business { get; set; }
    public Booking? Booking { get; set; }
}
