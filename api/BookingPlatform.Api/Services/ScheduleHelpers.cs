using System.Text.Json;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;

namespace BookingPlatform.Api.Services;

public static class ScheduleHelpers
{
    public static int[] ParseWorkDays(string? csv, string fallback = "1,2,3,4,5,6")
    {
        var source = string.IsNullOrWhiteSpace(csv) ? fallback : csv;
        return source
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(s => int.TryParse(s, out var n) ? n : -1)
            .Where(n => n >= 0 && n <= 6)
            .Distinct()
            .ToArray();
    }

    public static string FormatWorkDays(IEnumerable<int>? days)
    {
        var clean = (days ?? Array.Empty<int>())
            .Where(n => n >= 0 && n <= 6)
            .Distinct()
            .OrderBy(n => n)
            .ToArray();
        return clean.Length == 0 ? "1,2,3,4,5,6" : string.Join(',', clean);
    }

    public static bool TryParseTime(string? value, out TimeOnly time)
    {
        if (TimeOnly.TryParse(value, out time)) return true;
        return false;
    }

    public static string FormatTime(TimeOnly t) => t.ToString("HH:mm");

    public static string FormatDate(DateOnly d) => d.ToString("yyyy-MM-dd");

    public static string[] ParseFeatures(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return Array.Empty<string>();
        try
        {
            return JsonSerializer.Deserialize<string[]>(json) ?? Array.Empty<string>();
        }
        catch
        {
            return Array.Empty<string>();
        }
    }

    public static EffectiveSchedule GetEffectiveSchedule(Business business, StaffMember staff)
    {
        if (staff.UseBusinessSchedule)
        {
            return new EffectiveSchedule(
                ParseWorkDays(business.WorkDaysCsv),
                business.OpenTime,
                business.CloseTime,
                business.BreakEnabled,
                business.BreakStart,
                business.BreakEnd
            );
        }

        return new EffectiveSchedule(
            ParseWorkDays(staff.WorkDaysCsv, business.WorkDaysCsv),
            staff.OpenTime ?? business.OpenTime,
            staff.CloseTime ?? business.CloseTime,
            staff.BreakEnabled ?? business.BreakEnabled,
            staff.BreakStart ?? business.BreakStart,
            staff.BreakEnd ?? business.BreakEnd
        );
    }

    public static List<TimeOnly> GenerateSlots(EffectiveSchedule schedule, int intervalMinutes)
    {
        var slots = new List<TimeOnly>();
        if (intervalMinutes < 10 || schedule.CloseTime <= schedule.OpenTime) return slots;

        var current = schedule.OpenTime;
        while (current < schedule.CloseTime)
        {
            var inBreak = schedule.BreakEnabled
                          && schedule.BreakEnd > schedule.BreakStart
                          && current >= schedule.BreakStart
                          && current < schedule.BreakEnd;
            if (!inBreak)
            {
                slots.Add(current);
            }

            var next = current.AddMinutes(intervalMinutes);
            if (next <= current) break; // evita desbordamiento pasado medianoche
            current = next;
        }

        return slots;
    }

    public static PublicBusinessDto ToPublicDto(Business b) => new(
        b.Id,
        b.Slug,
        b.Name,
        b.BusinessType,
        b.Tagline,
        b.Address,
        b.AddressDetails,
        b.Phone,
        b.WhatsappNumber,
        b.Currency,
        b.TimeZone,
        b.StaffLabelSingular,
        b.StaffLabelPlural,
        ParseWorkDays(b.WorkDaysCsv),
        FormatTime(b.OpenTime),
        FormatTime(b.CloseTime),
        b.BreakEnabled,
        FormatTime(b.BreakStart),
        FormatTime(b.BreakEnd),
        b.SlotIntervalMinutes,
        b.MaxDaysAhead,
        b.MinNoticeMinutes
    );

    public static PublicStaffDto ToPublicStaffDto(Business b, StaffMember s)
    {
        var eff = GetEffectiveSchedule(b, s);
        return new PublicStaffDto(
            s.Id,
            s.Name,
            s.Specialty,
            s.Bio,
            s.UseBusinessSchedule,
            eff.WorkDays,
            FormatTime(eff.OpenTime),
            FormatTime(eff.CloseTime),
            eff.BreakEnabled,
            FormatTime(eff.BreakStart),
            FormatTime(eff.BreakEnd)
        );
    }

    public static AdminStaffDto ToAdminStaffDto(Business b, StaffMember s)
    {
        var eff = GetEffectiveSchedule(b, s);
        return new AdminStaffDto(
            s.Id,
            s.Name,
            s.Specialty,
            s.Bio,
            s.IsActive,
            s.SortOrder,
            s.UseBusinessSchedule,
            eff.WorkDays,
            FormatTime(eff.OpenTime),
            FormatTime(eff.CloseTime),
            eff.BreakEnabled,
            FormatTime(eff.BreakStart),
            FormatTime(eff.BreakEnd)
        );
    }

    public static PublicServiceDto ToPublicServiceDto(ServiceItem s) => new(
        s.Id,
        s.Name,
        s.BadgeText,
        s.Description,
        ParseFeatures(s.FeaturesJson),
        s.Price,
        s.DurationMinutes,
        s.IsFeatured,
        s.IsExtra,
        s.AllowExtraAddons,
        s.SortOrder
    );

    public static AdminServiceDto ToAdminServiceDto(ServiceItem s) => new(
        s.Id,
        s.Name,
        s.BadgeText,
        s.Description,
        ParseFeatures(s.FeaturesJson),
        s.Price,
        s.DurationMinutes,
        s.IsFeatured,
        s.IsExtra,
        s.AllowExtraAddons,
        s.SortOrder,
        s.IsActive
    );

    public static BookingDto ToBookingDto(Booking b) => new(
        b.Id,
        b.Code,
        FormatDate(b.Date),
        FormatTime(b.StartTime),
        FormatTime(b.EndTime),
        b.ServiceItemId,
        b.ServiceNameSnapshot,
        b.ExtrasSummary,
        b.TotalPrice,
        b.Currency,
        b.DurationMinutes,
        b.StaffMemberId,
        b.StaffNameSnapshot,
        b.ClientName,
        b.ClientPhone,
        b.Notes,
        b.Status,
        b.CreatedAtUtc,
        b.CustomerAccountId,
        b.ReferredByCustomerId
    );
}

public record EffectiveSchedule(
    int[] WorkDays,
    TimeOnly OpenTime,
    TimeOnly CloseTime,
    bool BreakEnabled,
    TimeOnly BreakStart,
    TimeOnly BreakEnd
);
