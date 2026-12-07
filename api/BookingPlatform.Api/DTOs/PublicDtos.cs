namespace BookingPlatform.Api.DTOs;

public record PublicBusinessDto(
    Guid Id,
    string Slug,
    string Name,
    string BusinessType,
    string Tagline,
    string Address,
    string AddressDetails,
    string Phone,
    string WhatsappNumber,
    string Currency,
    string TimeZone,
    string StaffLabelSingular,
    string StaffLabelPlural,
    int[] WorkDays,
    string OpenTime,
    string CloseTime,
    bool BreakEnabled,
    string BreakStart,
    string BreakEnd,
    int SlotIntervalMinutes,
    int MaxDaysAhead,
    int MinNoticeMinutes
);

public record PublicStaffDto(
    Guid Id,
    string Name,
    string Specialty,
    string Bio,
    bool UseBusinessSchedule,
    int[] WorkDays,
    string OpenTime,
    string CloseTime,
    bool BreakEnabled,
    string BreakStart,
    string BreakEnd
);

public record PublicServiceDto(
    Guid Id,
    string Name,
    string BadgeText,
    string Description,
    string[] Features,
    decimal Price,
    int DurationMinutes,
    bool IsFeatured,
    bool IsExtra,
    bool AllowExtraAddons,
    int SortOrder
);

public record PublicCouponPromoDto(
    bool ReferralCouponsEnabled,
    int ReferrerDiscountPercent,
    int ReferredDiscountPercent
);

public record PublicBootstrapResponse(
    PublicBusinessDto Business,
    List<PublicServiceDto> Services,
    List<PublicStaffDto> Staff,
    Dictionary<string, Dictionary<string, List<string>>> BusyByStaffAndDate,
    List<string> ClosedDates,
    Dictionary<string, List<string>> ClosedDatesByStaff,
    List<PublicCampaignDto> Campaigns,
    PublicCouponPromoDto? CouponPromo = null
);

public record CreatePublicBookingRequest(
    Guid ServiceId,
    List<Guid>? ExtraServiceIds,
    Guid? StaffMemberId, // null = cualquier profesional disponible
    string Date,         // yyyy-MM-dd
    string StartTime,    // HH:mm
    string ClientName,
    string ClientPhone,
    string? Notes,
    string? ReferralCode = null
);

public record BookingDto(
    Guid Id,
    string Code,
    string Date,
    string StartTime,
    string EndTime,
    Guid? ServiceItemId,
    string ServiceName,
    string? ExtrasSummary,
    decimal TotalPrice,
    string Currency,
    int DurationMinutes,
    Guid StaffMemberId,
    string StaffName,
    string ClientName,
    string ClientPhone,
    string? Notes,
    string Status,
    DateTime CreatedAtUtc,
    Guid? CustomerAccountId = null,
    Guid? ReferredByCustomerId = null
);
