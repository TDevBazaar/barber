namespace BookingPlatform.Api.DTOs;

public record CouponSettingsDto(
    bool ReferralCouponsEnabled,
    int ReferrerDiscountPercent,
    int ReferredDiscountPercent,
    int DefaultValidityDays,
    DateTime UpdatedAtUtc
);

public record UpdateCouponSettingsRequest(
    bool ReferralCouponsEnabled,
    int ReferrerDiscountPercent,
    int ReferredDiscountPercent,
    int DefaultValidityDays
);

public record CustomerCouponDto(
    Guid Id,
    string Code,
    string QrToken,
    string Title,
    string Description,
    string DiscountType,
    decimal DiscountValue,
    string SourceType,
    string Status,
    DateTime? ExpiresAtUtc,
    DateTime CreatedAtUtc,
    DateTime? RedeemedAtUtc,
    DateTime? RevokedAtUtc
);

public record AdminCustomerWalletDto(
    Guid CustomerId,
    string FullName,
    string Email,
    string Phone,
    string ReferralCode,
    int ActiveCouponsCount,
    int RedeemedCouponsCount,
    List<CustomerCouponDto> Coupons
);

public record CouponMovementDto(
    Guid Id,
    Guid? CouponId,
    string CouponCode,
    Guid? CustomerAccountId,
    string CustomerName,
    string MovementType,
    decimal? DiscountValue,
    string ActorType,
    string ActorName,
    string Details,
    string IpAddress,
    bool IsSuspicious,
    string Severity,
    string? AnomalyReason,
    DateTime? AcknowledgedAtUtc,
    DateTime CreatedAtUtc
);

public record AdminCouponsOverviewDto(
    CouponSettingsDto Settings,
    int TotalActiveCoupons,
    int TotalRedeemedCoupons,
    int UnacknowledgedAlertsCount,
    List<AdminCustomerWalletDto> Wallets,
    List<CouponMovementDto> RecentMovements,
    List<CouponMovementDto> ActiveAlerts
);

public record IssueManualCouponRequest(
    Guid CustomerAccountId,
    string? Title,
    string? Description,
    decimal DiscountPercent,
    int? ValidityDays
);

public record ScanCouponQrRequest(
    string QrOrCode,
    bool IsCameraScan = true
);

public record ScanCouponResultDto(
    bool Valid,
    string Status,
    string Message,
    bool IsSuspicious,
    string? AnomalyReason,
    Guid? CouponId,
    string? Code,
    string? Title,
    decimal? DiscountValue,
    string? DiscountType,
    string? CustomerName,
    string? CustomerPhone,
    DateTime? ExpiresAtUtc,
    DateTime? RedeemedAtUtc
);
