namespace BookingPlatform.Api.Entities;

public static class CouponStatuses
{
    public const string Active = "active";
    public const string Redeemed = "redeemed";
    public const string Revoked = "revoked";
    public const string Expired = "expired";
}

public static class CouponDiscountTypes
{
    public const string Percent = "percent";
    public const string Fixed = "fixed";
}

public static class CouponSourceTypes
{
    public const string ReferralInviter = "referral_inviter";
    public const string ReferralInvited = "referral_invited";
    public const string AdminManual = "admin_manual";
    public const string Campaign = "campaign";
    public const string General = "general";
}

public static class CouponMovementTypes
{
    public const string IssuedReferralInviter = "issued_referral_inviter";
    public const string IssuedReferralInvited = "issued_referral_invited";
    public const string IssuedLoyaltyMilestone = "issued_loyalty_milestone";
    public const string IssuedManual = "issued_manual";
    public const string RedeemedQr = "redeemed_qr";
    public const string RedeemedManual = "redeemed_manual";
    public const string Revoked = "revoked";
    public const string ScanRejectedUsed = "scan_rejected_used";
    public const string ScanRejectedInvalid = "scan_rejected_invalid";
    public const string ScanRejectedExpired = "scan_rejected_expired";
    public const string ReferralBlockedSuspicious = "referral_blocked_suspicious";
    public const string SettingsUpdated = "settings_updated";
}

/// <summary>
/// Configuración general de cupones por negocio (permite ajustar % de descuento,
/// vigencia y activación automática por referidos).
/// </summary>
public class CouponSettings
{
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    public bool ReferralCouponsEnabled { get; set; } = true;
    public int ReferrerDiscountPercent { get; set; } = 15;
    public int ReferredDiscountPercent { get; set; } = 15;
    public int DefaultValidityDays { get; set; } = 60; // 0 = sin vencimiento

    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Cupón único almacenado en la bolsa de una cuenta de cliente.
/// Cada cupón tiene un QrToken criptográficamente único e irrepetible.
/// </summary>
public class CustomerCoupon
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    public Guid CustomerAccountId { get; set; }
    public CustomerAccount? CustomerAccount { get; set; }

    public string Code { get; set; } = string.Empty;
    public string QrToken { get; set; } = string.Empty;

    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string DiscountType { get; set; } = CouponDiscountTypes.Percent;
    public decimal DiscountValue { get; set; } = 15;

    public string SourceType { get; set; } = CouponSourceTypes.General;
    public Guid? RelatedCustomerAccountId { get; set; }
    public Guid? RelatedBookingId { get; set; }

    public string Status { get; set; } = CouponStatuses.Active;
    public DateTime? ExpiresAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? RedeemedAtUtc { get; set; }
    public Guid? RedeemedByUserId { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
}

/// <summary>
/// Registro anti-duplicado de premios por referido (evita emitir dobles cupones
/// al mismo cliente o al mismo número de teléfono).
/// </summary>
public class CouponReferralGrant
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    public Guid ReferrerCustomerId { get; set; }
    public Guid? ReferredCustomerId { get; set; }
    public string ReferredPhoneDigits { get; set; } = string.Empty;
    public Guid? ReferrerCouponId { get; set; }
    public Guid? ReferredCouponId { get; set; }
    public string Source { get; set; } = "register";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Auditoría inmutable de todos los movimientos de cupones y alertas de movimientos extraños.
/// </summary>
public class CouponMovement
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    public Guid? CouponId { get; set; }
    public string CouponCode { get; set; } = string.Empty;
    public Guid? CustomerAccountId { get; set; }
    public string CustomerNameSnapshot { get; set; } = string.Empty;

    public string MovementType { get; set; } = string.Empty;
    public decimal? DiscountValue { get; set; }
    public string ActorType { get; set; } = "system";
    public Guid? ActorUserId { get; set; }
    public string ActorName { get; set; } = string.Empty;
    public string Details { get; set; } = string.Empty;
    public string IpAddress { get; set; } = string.Empty;

    public bool IsSuspicious { get; set; } = false;
    public string Severity { get; set; } = "info"; // info | warning | critical
    public string? AnomalyReason { get; set; }
    public DateTime? AcknowledgedAtUtc { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Registro anti-duplicado de cupones otorgados por hitos de la Tarjeta de 10 Cortes
/// (Corte 5: cupón % definido por admin, Corte 10: cupón 100% corte gratis por ciclo).
/// </summary>
public class LoyaltyMilestoneGrant
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    public Guid CampaignId { get; set; }
    public Guid CustomerAccountId { get; set; }

    public int CycleNumber { get; set; } = 1;    // Ciclo 1 = cortes 1..10, Ciclo 2 = cortes 11..20...
    public int MilestoneStep { get; set; } = 5;  // 5 | 10
    public Guid CouponId { get; set; }
    public int DiscountPercent { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
