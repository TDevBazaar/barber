namespace BookingPlatform.Api.Entities;

public class ServiceItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    public string Name { get; set; } = string.Empty;
    public string BadgeText { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string FeaturesJson { get; set; } = "[]";
    public decimal Price { get; set; }
    public int DurationMinutes { get; set; } = 45;
    public bool IsFeatured { get; set; }
    public bool IsExtra { get; set; }
    public bool AllowExtraAddons { get; set; }
    public int SortOrder { get; set; } = 1;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
