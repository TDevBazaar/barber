namespace BookingPlatform.Api.DTOs;

// ---------- Cuentas de clientes ----------
public record CustomerRegisterRequest(string FullName, string Email, string Phone, string Password, string? ReferralCode = null);
public record CustomerLoginRequest(string Email, string Password);

public record CustomerProfileDto(
    Guid Id,
    string FullName,
    string Email,
    string Phone,
    string ReferralCode,
    DateTime CreatedAtUtc
);

public record CustomerAuthResponse(
    string Token,
    DateTime ExpiresAtUtc,
    CustomerProfileDto Customer,
    CustomerCouponDto? WelcomeCoupon = null
);

public record CustomerBookingDto(
    Guid Id,
    string Code,
    string Date,
    string StartTime,
    string ServiceName,
    decimal TotalPrice,
    string Currency,
    string StaffName,
    string Status
);

public record CustomerMeResponse(
    CustomerProfileDto Customer,
    List<CustomerBookingDto> Bookings,
    List<PublicCampaignDto> Campaigns,
    List<CustomerCouponDto> Coupons
);

// ---------- Campañas (vista pública / cliente) ----------
public record PublicLeaderRowDto(int Rank, string Name, decimal Score);

public record MyCampaignProgressDto(
    bool IsEnrolled,
    decimal Score,
    int? Rank,
    bool GoalReached,
    bool RewardClaimed
);

public record PublicCampaignDto(
    Guid Id,
    string Title,
    string Description,
    string Mode,
    string MetricType,
    decimal? TargetValue,
    int TopCount,
    string RewardTitle,
    string RewardDetails,
    string StartDate,
    string EndDate,
    bool AutoEnroll,
    string Status,
    int DaysLeft,
    int ParticipantsCount,
    int GoalReachedCount,
    List<PublicLeaderRowDto> Leaderboard,
    MyCampaignProgressDto? Me
);

// ---------- Campañas (panel del dueño) ----------
public record UpsertCampaignRequest(
    string Title,
    string? Description,
    string Mode,
    string MetricType,
    decimal? TargetValue,
    int? TopCount,
    string? RewardTitle,
    string? RewardDetails,
    string StartDate,
    string EndDate,
    bool AutoEnroll,
    bool IsActive
);

public record AdminCampaignDto(
    Guid Id,
    string Title,
    string Description,
    string Mode,
    string MetricType,
    decimal? TargetValue,
    int TopCount,
    string RewardTitle,
    string RewardDetails,
    string StartDate,
    string EndDate,
    bool AutoEnroll,
    bool IsActive,
    string Status,
    int DaysLeft,
    int ParticipantsCount,
    int GoalReachedCount,
    DateTime CreatedAtUtc
);

public record AdminStandingRowDto(
    Guid CustomerId,
    string FullName,
    string Email,
    string Phone,
    decimal Score,
    int? Rank,
    bool GoalReached,
    bool IsEnrolled,
    bool RewardClaimed,
    DateTime? RewardClaimedAtUtc
);

public record AdminStandingsResponse(AdminCampaignDto Campaign, List<AdminStandingRowDto> Standings);

public record AddCampaignBonusRequest(Guid CustomerAccountId, decimal? Amount, string? Note);

public record ToggleRewardRequest(bool Claimed);

public record AdminCustomerDto(
    Guid Id,
    string FullName,
    string Email,
    string Phone,
    string ReferralCode,
    int CompletedVisits,
    DateTime CreatedAtUtc
);
