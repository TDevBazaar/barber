using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Services;

/// <summary>
/// Motor de campañas: calcula rankings (Top N), misiones y la Tarjeta Destacada
/// de 10 Cortes (al corte 5 cupón % configurable por admin, al corte 10 corte gratis)
/// a partir de citas COMPLETADAS + créditos/infracciones manuales (+/-).
/// </summary>
public class CampaignService
{
    private readonly AppDbContext _db;
    private readonly CouponService _coupons;

    public CampaignService(AppDbContext db, CouponService coupons)
    {
        _db = db;
        _coupons = coupons;
    }

    public record StandingRow(
        Guid CustomerId,
        string FullName,
        string PublicName,
        string Email,
        string Phone,
        decimal Score,
        int? Rank,
        bool GoalReached,
        bool IsEnrolled,
        bool RewardClaimed,
        DateTime? RewardClaimedAtUtc
    );

    public static DateOnly Today(Business business)
    {
        try
        {
            var tz = TimeZoneInfo.FindSystemTimeZoneById(business.TimeZone);
            return DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz));
        }
        catch
        {
            return DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-5));
        }
    }

    public static string GetStatus(Campaign c, DateOnly today)
    {
        if (c.IsFeaturedPermanent) return "active";
        if (!c.IsActive) return "paused";
        if (today < c.StartDate) return "upcoming";
        if (today > c.EndDate) return "ended";
        return "active";
    }

    public static int DaysLeft(Campaign c, DateOnly today)
    {
        if (c.IsFeaturedPermanent) return 9999;
        if (today > c.EndDate) return 0;
        return c.EndDate.DayNumber - today.DayNumber;
    }

    public static string ToPublicName(string fullName)
    {
        var parts = (fullName ?? string.Empty).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0) return "Cliente";
        if (parts.Length == 1) return parts[0];
        return $"{parts[0]} {char.ToUpperInvariant(parts[1][0])}.";
    }

    public static (int Stamps, int Cycle, int CompletedCards, bool MidUnlocked, bool FinalUnlocked) ComputeLoyaltyMetrics(decimal score)
    {
        var s = Math.Max(0, (int)Math.Floor(score));
        var completedCards = s / 10;
        var stamps = s == 0 ? 0 : (s % 10 == 0 ? 10 : s % 10);
        var cycle = s == 0 ? 1 : ((s - 1) / 10) + 1;
        return (stamps, cycle, completedCards, stamps >= 5, stamps == 10);
    }

    /// <summary>
    /// Garantiza que cada negocio tenga siempre su campaña destacada permanente de 10 cortes activa.
    /// </summary>
    public async Task<Campaign> EnsureFeaturedLoyaltyCampaignAsync(Business business)
    {
        var existing = await _db.Campaigns
            .FirstOrDefaultAsync(c => c.BusinessId == business.Id && (c.IsFeaturedPermanent || c.Mode == CampaignModes.LoyaltyCard));

        if (existing is not null)
        {
            var dirty = false;
            if (!existing.IsFeaturedPermanent) { existing.IsFeaturedPermanent = true; dirty = true; }
            if (!existing.IsActive) { existing.IsActive = true; dirty = true; }
            if (!existing.AutoEnroll) { existing.AutoEnroll = true; dirty = true; }
            if (existing.Mode != CampaignModes.LoyaltyCard) { existing.Mode = CampaignModes.LoyaltyCard; dirty = true; }
            if (existing.MidMilestonePercent <= 0 || existing.MidMilestonePercent > 100) { existing.MidMilestonePercent = 20; dirty = true; }
            if (existing.MidMilestoneValidityDays < 0 || existing.MidMilestoneValidityDays > 365) { existing.MidMilestoneValidityDays = 30; dirty = true; }
            if (existing.EndDate.Year < 2090) { existing.EndDate = new DateOnly(2099, 12, 31); dirty = true; }
            if (dirty) await _db.SaveChangesAsync();
            return existing;
        }

        var created = new Campaign
        {
            BusinessId = business.Id,
            Title = "Tarjeta de Puntos · 10 Cortes",
            Description = "Completa tus citas y llena tus 10 sellos. Al 5º corte recibes un cupón regalo automático en tu bolsa QR y al 10º corte ¡tu próximo corte es gratis!",
            Mode = CampaignModes.LoyaltyCard,
            MetricType = CampaignMetrics.Visits,
            TargetValue = 10,
            TopCount = 3,
            MidMilestonePercent = 20,
            MidMilestoneValidityDays = 30,
            RewardTitle = "Corte 5: 20% OFF · Corte 10: Corte Gratis",
            RewardDetails = "Al completar el corte 5 y el corte 10, tus cupones únicos QR se agregan automáticamente a tu bolsa.",
            StartDate = new DateOnly(2025, 1, 1),
            EndDate = new DateOnly(2099, 12, 31),
            AutoEnroll = true,
            IsActive = true,
            IsFeaturedPermanent = true,
        };
        _db.Campaigns.Add(created);
        await _db.SaveChangesAsync();
        return created;
    }

    /// <summary>
    /// Recalcula el puntaje real del cliente en la Tarjeta de 10 Cortes y emite automáticamente
    /// los cupones QR de Corte #5 (% admin) o Corte #10 (100% gratis) si alcanzó el hito.
    /// </summary>
    public async Task<List<CustomerCouponDto>> EvaluateLoyaltyForCustomerAsync(
        Business business,
        Guid customerAccountId,
        Guid? relatedBookingId = null,
        string ipAddress = "")
    {
        var customer = await _db.CustomerAccounts
            .FirstOrDefaultAsync(c => c.Id == customerAccountId && c.BusinessId == business.Id && c.IsActive);
        if (customer is null) return new List<CustomerCouponDto>();

        var campaign = await EnsureFeaturedLoyaltyCampaignAsync(business);

        var completedCount = await _db.Bookings.AsNoTracking()
            .CountAsync(b => b.BusinessId == business.Id
                             && b.Status == BookingStatuses.Completed
                             && b.CustomerAccountId == customer.Id
                             && b.Date >= campaign.StartDate
                             && b.Date <= campaign.EndDate);

        var bonusSum = await _db.CampaignBonusEvents.AsNoTracking()
            .Where(x => x.BusinessId == business.Id && x.CampaignId == campaign.Id && x.CustomerAccountId == customer.Id && x.MetricType == campaign.MetricType)
            .SumAsync(x => (decimal?)x.Amount) ?? 0m;

        var netScore = Math.Max(0, (int)Math.Floor(completedCount + bonusSum));
        return await _coupons.EnsureLoyaltyMilestoneCouponsAsync(business, campaign, customer, netScore, relatedBookingId, ipAddress);
    }

    public async Task<List<StandingRow>> ComputeStandingsAsync(Campaign c)
    {
        var enrollments = await _db.CampaignEnrollments
            .AsNoTracking()
            .Where(e => e.CampaignId == c.Id)
            .ToListAsync();
        var enrollmentMap = enrollments.ToDictionary(e => e.CustomerAccountId);

        var customersQuery = _db.CustomerAccounts.AsNoTracking()
            .Where(x => x.BusinessId == c.BusinessId && x.IsActive);

        if (!c.AutoEnroll)
        {
            var enrolledIds = enrollments.Select(e => e.CustomerAccountId).ToList();
            customersQuery = customersQuery.Where(x => enrolledIds.Contains(x.Id));
        }

        var customers = await customersQuery.ToListAsync();
        if (customers.Count == 0) return new List<StandingRow>();

        var completed = await _db.Bookings.AsNoTracking()
            .Where(b => b.BusinessId == c.BusinessId
                        && b.Status == BookingStatuses.Completed
                        && b.Date >= c.StartDate
                        && b.Date <= c.EndDate
                        && (b.CustomerAccountId != null || b.ReferredByCustomerId != null))
            .Select(b => new { b.CustomerAccountId, b.ReferredByCustomerId, b.TotalPrice })
            .ToListAsync();

        var bonuses = await _db.CampaignBonusEvents.AsNoTracking()
            .Where(x => x.BusinessId == c.BusinessId && x.CampaignId == c.Id && x.MetricType == c.MetricType)
            .Select(x => new { x.CustomerAccountId, x.Amount })
            .ToListAsync();

        var referralGrants = c.MetricType == CampaignMetrics.Referrals
            ? await _db.CouponReferralGrants.AsNoTracking()
                .Where(g => g.BusinessId == c.BusinessId && g.Source == "register" && g.ReferrerCouponId != null)
                .Select(g => new { g.ReferrerCustomerId, g.ReferredCustomerId, g.CreatedAtUtc })
                .ToListAsync()
            : null;

        var rows = new List<(CustomerAccount Customer, decimal Score, DateTime TieBreaker)>();
        foreach (var cust in customers)
        {
            decimal score = c.MetricType switch
            {
                CampaignMetrics.Visits => completed.Count(b => b.CustomerAccountId == cust.Id),
                CampaignMetrics.Spend => completed.Where(b => b.CustomerAccountId == cust.Id).Sum(b => b.TotalPrice),
                CampaignMetrics.Referrals => (referralGrants?.Count(g =>
                {
                    if (g.ReferrerCustomerId != cust.Id || g.ReferredCustomerId == cust.Id) return false;
                    var grantDate = DateOnly.FromDateTime(g.CreatedAtUtc.AddHours(-5));
                    return grantDate >= c.StartDate && grantDate <= c.EndDate;
                }) ?? 0),
                _ => 0,
            };
            score += bonuses.Where(x => x.CustomerAccountId == cust.Id).Sum(x => x.Amount);

            if (c.Mode == CampaignModes.LoyaltyCard && score < 0)
            {
                score = 0;
            }

            var tie = enrollmentMap.TryGetValue(cust.Id, out var en) ? en.EnrolledAtUtc : cust.CreatedAtUtc;
            rows.Add((cust, score, tie));
        }

        var ordered = rows
            .OrderByDescending(r => r.Score)
            .ThenBy(r => r.TieBreaker)
            .ToList();

        var result = new List<StandingRow>();
        var rank = 0;
        foreach (var r in ordered)
        {
            int? currentRank = null;
            if (r.Score > 0)
            {
                rank++;
                currentRank = rank;
            }

            var goalReached = c.Mode switch
            {
                CampaignModes.LoyaltyCard => r.Score >= 5,
                CampaignModes.Mission => c.TargetValue.HasValue && r.Score >= c.TargetValue.Value,
                _ => currentRank.HasValue && currentRank.Value <= c.TopCount,
            };

            enrollmentMap.TryGetValue(r.Customer.Id, out var enrollment);

            result.Add(new StandingRow(
                r.Customer.Id,
                r.Customer.FullName,
                ToPublicName(r.Customer.FullName),
                r.Customer.Email,
                r.Customer.Phone,
                r.Score,
                currentRank,
                goalReached,
                c.AutoEnroll || enrollment is not null,
                enrollment?.RewardClaimed ?? false,
                enrollment?.RewardClaimedAtUtc
            ));
        }

        return result;
    }

    public async Task<int> CountParticipantsAsync(Campaign c)
    {
        if (c.AutoEnroll)
            return await _db.CustomerAccounts.CountAsync(x => x.BusinessId == c.BusinessId && x.IsActive);
        return await _db.CampaignEnrollments.CountAsync(e => e.CampaignId == c.Id);
    }

    public async Task<PublicCampaignDto> ToPublicDtoAsync(Campaign c, DateOnly today, Guid? customerId)
    {
        var standings = await ComputeStandingsAsync(c);
        var leaderboard = standings
            .Where(s => s.Rank.HasValue)
            .Take(Math.Max(1, c.TopCount))
            .Select(s => new PublicLeaderRowDto(s.Rank!.Value, s.PublicName, s.Score))
            .ToList();

        MyCampaignProgressDto? me = null;
        if (customerId.HasValue)
        {
            var mine = standings.FirstOrDefault(s => s.CustomerId == customerId.Value);
            if (mine is null)
            {
                me = new MyCampaignProgressDto(false, 0, null, false, false);
            }
            else if (c.Mode == CampaignModes.LoyaltyCard)
            {
                var (stamps, cycle, completedCards, midUnlocked, finalUnlocked) = ComputeLoyaltyMetrics(mine.Score);

                // Buscar si los cupones QR de este ciclo siguen activos en la bolsa del cliente
                var cycleGrants = await _db.LoyaltyMilestoneGrants.AsNoTracking()
                    .Where(g => g.BusinessId == c.BusinessId
                                && g.CampaignId == c.Id
                                && g.CustomerAccountId == customerId.Value
                                && g.CycleNumber == cycle)
                    .ToListAsync();

                Guid? midCouponId = null;
                Guid? finalCouponId = null;
                if (cycleGrants.Count > 0)
                {
                    var grantCouponIds = cycleGrants.Select(g => g.CouponId).ToList();
                    var activeIds = await _db.CustomerCoupons.AsNoTracking()
                        .Where(cp => cp.BusinessId == c.BusinessId
                                     && cp.CustomerAccountId == customerId.Value
                                     && cp.Status == CouponStatuses.Active
                                     && grantCouponIds.Contains(cp.Id))
                        .Select(cp => cp.Id)
                        .ToListAsync();
                    var activeSet = activeIds.ToHashSet();

                    var g5 = cycleGrants.FirstOrDefault(g => g.MilestoneStep == 5);
                    if (g5 is not null && activeSet.Contains(g5.CouponId)) midCouponId = g5.CouponId;

                    var g10 = cycleGrants.FirstOrDefault(g => g.MilestoneStep == 10);
                    if (g10 is not null && activeSet.Contains(g10.CouponId)) finalCouponId = g10.CouponId;
                }

                me = new MyCampaignProgressDto(
                    mine.IsEnrolled,
                    mine.Score,
                    mine.Rank,
                    mine.GoalReached,
                    mine.RewardClaimed,
                    stamps,
                    cycle,
                    completedCards,
                    midUnlocked,
                    finalUnlocked,
                    midCouponId,
                    finalCouponId
                );
            }
            else
            {
                me = new MyCampaignProgressDto(mine.IsEnrolled, mine.Score, mine.Rank, mine.GoalReached, mine.RewardClaimed);
            }
        }

        return new PublicCampaignDto(
            c.Id,
            c.Title,
            c.Description,
            c.Mode,
            c.MetricType,
            c.TargetValue,
            c.TopCount,
            c.RewardTitle,
            c.RewardDetails,
            ScheduleHelpers.FormatDate(c.StartDate),
            ScheduleHelpers.FormatDate(c.EndDate),
            c.AutoEnroll,
            GetStatus(c, today),
            DaysLeft(c, today),
            standings.Count,
            standings.Count(s => s.GoalReached),
            leaderboard,
            me,
            c.IsFeaturedPermanent,
            Math.Clamp(c.MidMilestonePercent > 0 ? c.MidMilestonePercent : 20, 1, 100),
            Math.Clamp(c.MidMilestoneValidityDays, 0, 365)
        );
    }

    public async Task<List<PublicCampaignDto>> GetPublicCampaignsAsync(Business business, Guid? customerId)
    {
        await EnsureFeaturedLoyaltyCampaignAsync(business);

        var today = Today(business);
        var campaigns = await _db.Campaigns.AsNoTracking()
            .Where(c => c.BusinessId == business.Id && (c.IsFeaturedPermanent || (c.IsActive && c.EndDate >= today)))
            .OrderByDescending(c => c.IsFeaturedPermanent)
            .ThenBy(c => c.EndDate)
            .ToListAsync();

        var list = new List<PublicCampaignDto>();
        foreach (var c in campaigns)
        {
            list.Add(await ToPublicDtoAsync(c, today, customerId));
        }
        return list;
    }

    public async Task<AdminCampaignDto> ToAdminDtoAsync(Campaign c, DateOnly today)
    {
        var standings = await ComputeStandingsAsync(c);
        return new AdminCampaignDto(
            c.Id,
            c.Title,
            c.Description,
            c.Mode,
            c.MetricType,
            c.TargetValue,
            c.TopCount,
            c.RewardTitle,
            c.RewardDetails,
            ScheduleHelpers.FormatDate(c.StartDate),
            ScheduleHelpers.FormatDate(c.EndDate),
            c.AutoEnroll,
            c.IsActive,
            GetStatus(c, today),
            DaysLeft(c, today),
            standings.Count,
            standings.Count(s => s.GoalReached),
            c.CreatedAtUtc,
            c.IsFeaturedPermanent,
            Math.Clamp(c.MidMilestonePercent > 0 ? c.MidMilestonePercent : 20, 1, 100),
            Math.Clamp(c.MidMilestoneValidityDays, 0, 365)
        );
    }
}
