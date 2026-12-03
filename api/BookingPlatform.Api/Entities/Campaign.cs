namespace BookingPlatform.Api.Entities;

public class Campaign
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Business? Business { get; set; }

    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;

    public string Mode { get; set; } = CampaignModes.Ranking;       // ranking | mission
    public string MetricType { get; set; } = CampaignMetrics.Visits; // visits | spend | referrals

    public decimal? TargetValue { get; set; } // meta para misiones
    public int TopCount { get; set; } = 3;    // puestos del podio para rankings

    public string RewardTitle { get; set; } = string.Empty;
    public string RewardDetails { get; set; } = string.Empty;

    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }

    public bool AutoEnroll { get; set; } = true;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public ICollection<CampaignEnrollment> Enrollments { get; set; } = new List<CampaignEnrollment>();
}

public class CampaignEnrollment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }

    public Guid CampaignId { get; set; }
    public Campaign? Campaign { get; set; }

    public Guid CustomerAccountId { get; set; }
    public CustomerAccount? CustomerAccount { get; set; }

    public DateTime EnrolledAtUtc { get; set; } = DateTime.UtcNow;
    public bool RewardClaimed { get; set; }
    public DateTime? RewardClaimedAtUtc { get; set; }
}

/// <summary>
/// Crédito manual registrado por el dueño (ej. +1 acompañante presencial).
/// </summary>
public class CampaignBonusEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }

    public Guid? CampaignId { get; set; }
    public Campaign? Campaign { get; set; }

    public Guid CustomerAccountId { get; set; }
    public CustomerAccount? CustomerAccount { get; set; }

    public string MetricType { get; set; } = CampaignMetrics.Referrals;
    public decimal Amount { get; set; } = 1;
    public string Note { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public static class CampaignModes
{
    public const string Ranking = "ranking";
    public const string Mission = "mission";
    public static readonly HashSet<string> All = new(StringComparer.OrdinalIgnoreCase) { Ranking, Mission };
}

public static class CampaignMetrics
{
    public const string Visits = "visits";
    public const string Spend = "spend";
    public const string Referrals = "referrals";
    public static readonly HashSet<string> All = new(StringComparer.OrdinalIgnoreCase) { Visits, Spend, Referrals };
}
