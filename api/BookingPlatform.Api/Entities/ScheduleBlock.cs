namespace BookingPlatform.Api.Entities;

public class ScheduleBlock
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    // Null = bloquea todo el negocio; con valor = bloquea solo a ese profesional
    public Guid? StaffMemberId { get; set; }
    public StaffMember? StaffMember { get; set; }

    public DateOnly Date { get; set; }

    // Null = día completo cerrado; con valor = hora específica bloqueada
    public TimeOnly? StartTime { get; set; }
    public string Reason { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
