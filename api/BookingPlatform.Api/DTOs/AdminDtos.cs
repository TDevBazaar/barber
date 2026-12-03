namespace BookingPlatform.Api.DTOs;

public record UpdateBusinessRequest(
    string Name,
    string BusinessType,
    string Tagline,
    string Address,
    string AddressDetails,
    string Phone,
    string WhatsappNumber,
    string Currency,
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
    int MinNoticeMinutes,
    string? AllowedOriginsCsv
);

public record UpsertServiceRequest(
    string Name,
    string? BadgeText,
    string? Description,
    string[]? Features,
    decimal Price,
    int DurationMinutes,
    bool IsFeatured,
    bool IsExtra,
    bool AllowExtraAddons,
    int SortOrder,
    bool IsActive
);

public record AdminServiceDto(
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
    int SortOrder,
    bool IsActive
);

public record UpsertStaffRequest(
    string Name,
    string? Specialty,
    string? Bio,
    bool IsActive,
    int SortOrder,
    bool UseBusinessSchedule,
    int[]? WorkDays,
    string? OpenTime,
    string? CloseTime,
    bool? BreakEnabled,
    string? BreakStart,
    string? BreakEnd
);

public record AdminStaffDto(
    Guid Id,
    string Name,
    string Specialty,
    string Bio,
    bool IsActive,
    int SortOrder,
    bool UseBusinessSchedule,
    int[] WorkDays,
    string OpenTime,
    string CloseTime,
    bool BreakEnabled,
    string BreakStart,
    string BreakEnd
);

public record CreateManualBookingRequest(
    Guid ServiceId,
    List<Guid>? ExtraServiceIds,
    Guid StaffMemberId,
    string Date,
    string StartTime,
    string ClientName,
    string ClientPhone,
    string? Notes,
    string? Status
);

public record UpdateBookingStatusRequest(string Status);

public record CreateBlockRequest(
    Guid? StaffMemberId, // null = todo el negocio
    string Date,         // yyyy-MM-dd
    string? StartTime,   // null o vacío = día completo
    string? Reason
);

public record ScheduleBlockDto(
    Guid Id,
    Guid? StaffMemberId,
    string? StaffName,
    string Date,
    string? StartTime,
    string Reason,
    DateTime CreatedAtUtc
);

// SuperAdmin DTOs
public record SuperAdminBusinessSummaryDto(
    Guid Id,
    string Slug,
    string Name,
    string BusinessType,
    string Currency,
    string Phone,
    string? OwnerEmail,
    bool IsActive,
    int ActiveStaffCount,
    int ActiveServicesCount,
    int TotalBookingsCount,
    string AllowedOriginsCsv,
    DateTime CreatedAtUtc
);

public record CreateBusinessTenantRequest(
    string Slug,
    string Name,
    string BusinessType,
    string? Tagline,
    string? Address,
    string? AddressDetails,
    string? Phone,
    string? WhatsappNumber,
    string? Currency,
    string? StaffLabelSingular,
    string? StaffLabelPlural,
    string OwnerEmail,
    string OwnerFullName,
    string OwnerPassword,
    string? InitialStaffName,
    string? AllowedOriginsCsv
);

public record UpdateBusinessTenantStatusRequest(
    bool IsActive,
    string? AllowedOriginsCsv
);
