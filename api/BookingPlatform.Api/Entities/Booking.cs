namespace BookingPlatform.Api.Entities;

public class Booking
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    public Guid StaffMemberId { get; set; }
    public StaffMember? StaffMember { get; set; }

    public Guid? ServiceItemId { get; set; }
    public ServiceItem? ServiceItem { get; set; }

    // Cliente con cuenta (null = cita como invitado)
    public Guid? CustomerAccountId { get; set; }
    public CustomerAccount? CustomerAccount { get; set; }

    // Cliente que lo refirió mediante su código (acompañante)
    public Guid? ReferredByCustomerId { get; set; }
    public CustomerAccount? ReferredByCustomer { get; set; }

    public string Code { get; set; } = string.Empty;
    public DateOnly Date { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }

    // Snapshot inmutable para preservar historial aunque el dueño cambie precios o nombres
    public string ServiceNameSnapshot { get; set; } = string.Empty;
    public string? ExtrasSummary { get; set; }
    public decimal TotalPrice { get; set; }
    public string Currency { get; set; } = "CUP";
    public int DurationMinutes { get; set; }
    public string StaffNameSnapshot { get; set; } = string.Empty;

    public string ClientName { get; set; } = string.Empty;
    public string ClientPhone { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public string Status { get; set; } = BookingStatuses.Pending;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public static class BookingStatuses
{
    public const string Pending = "pending";
    public const string Confirmed = "confirmed";
    public const string Completed = "completed";
    public const string Cancelled = "cancelled";

    public static readonly HashSet<string> All = new(StringComparer.OrdinalIgnoreCase)
    {
        Pending, Confirmed, Completed, Cancelled
    };
}
