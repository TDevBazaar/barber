using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Services;

/// <summary>
/// Motor de campañas: calcula rankings (Top N) y progreso de misiones en vivo
/// a partir de citas COMPLETADAS + créditos manuales dentro de la vigencia.
/// </summary>
public class CampaignService
{
    private readonly AppDbContext _db;

    public CampaignService(AppDbContext db)
    {
        _db = db;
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
        if (!c.IsActive) return "paused";
        if (today < c.StartDate) return "upcoming";
        if (today > c.EndDate) return "ended";
        return "active";
    }

    public static int DaysLeft(Campaign c, DateOnly today)
    {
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

        var rows = new List<(CustomerAccount Customer, decimal Score, DateTime TieBreaker)>();
        foreach (var cust in customers)
        {
            decimal score = c.MetricType switch
            {
                CampaignMetrics.Visits => completed.Count(b => b.CustomerAccountId == cust.Id),
                CampaignMetrics.Spend => completed.Where(b => b.CustomerAccountId == cust.Id).Sum(b => b.TotalPrice),
                CampaignMetrics.Referrals => completed.Count(b => b.ReferredByCustomerId == cust.Id && b.CustomerAccountId != cust.Id),
                _ => 0,
            };
            score += bonuses.Where(x => x.CustomerAccountId == cust.Id).Sum(x => x.Amount);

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

            var goalReached = c.Mode == CampaignModes.Mission
                ? c.TargetValue.HasValue && r.Score >= c.TargetValue.Value
                : currentRank.HasValue && currentRank.Value <= c.TopCount;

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
            me = mine is null
                ? new MyCampaignProgressDto(false, 0, null, false, false)
                : new MyCampaignProgressDto(mine.IsEnrolled, mine.Score, mine.Rank, mine.GoalReached, mine.RewardClaimed);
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
            me
        );
    }

    public async Task<List<PublicCampaignDto>> GetPublicCampaignsAsync(Business business, Guid? customerId)
    {
        var today = Today(business);
        var campaigns = await _db.Campaigns.AsNoTracking()
            .Where(c => c.BusinessId == business.Id && c.IsActive && c.EndDate >= today)
            .OrderBy(c => c.EndDate)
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
            c.CreatedAtUtc
        );
    }
}
