namespace BookingPlatform.Api.Entities;

public class Business
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string BusinessType { get; set; } = "general";
    public string Tagline { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string AddressDetails { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string WhatsappNumber { get; set; } = string.Empty;
    public string Currency { get; set; } = "CUP";
    public string TimeZone { get; set; } = "America/Havana";

    // Etiquetas adaptables al tipo de negocio (ej. Barbero/Barberos, Especialista/Especialistas)
    public string StaffLabelSingular { get; set; } = "Especialista";
    public string StaffLabelPlural { get; set; } = "Especialistas";

    // Horario base del negocio
    public string WorkDaysCsv { get; set; } = "1,2,3,4,5,6"; // 0=Dom .. 6=Sab
    public TimeOnly OpenTime { get; set; } = new(9, 0);
    public TimeOnly CloseTime { get; set; } = new(20, 0);
    public bool BreakEnabled { get; set; } = true;
    public TimeOnly BreakStart { get; set; } = new(12, 30);
    public TimeOnly BreakEnd { get; set; } = new(13, 30);
    public int SlotIntervalMinutes { get; set; } = 45;
    public int MaxDaysAhead { get; set; } = 30;
    public int MinNoticeMinutes { get; set; } = 30;

    // Plataforma / SaaS
    public string AllowedOriginsCsv { get; set; } = "*";
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public ICollection<User> Users { get; set; } = new List<User>();
    public ICollection<StaffMember> StaffMembers { get; set; } = new List<StaffMember>();
    public ICollection<ServiceItem> Services { get; set; } = new List<ServiceItem>();
    public ICollection<Booking> Bookings { get; set; } = new List<Booking>();
    public ICollection<ScheduleBlock> ScheduleBlocks { get; set; } = new List<ScheduleBlock>();
}
