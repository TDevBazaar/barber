using System.Collections.Concurrent;
using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Services;

public class BookingService
{
    private readonly AppDbContext _db;

    // Semáforo en memoria por negocio+fecha (adicional al índice único en BD)
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> BookingLocks = new();

    public BookingService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<(bool Ok, int StatusCode, string? Code, string? Error, BookingDto? Booking)> CreateAsync(
        Business business,
        Guid serviceId,
        List<Guid>? extraServiceIds,
        Guid? requestedStaffId,
        string dateRaw,
        string startTimeRaw,
        string clientName,
        string clientPhone,
        string? notes,
        bool isAdmin,
        string? initialStatus = null,
        Guid? customerAccountId = null,
        string? referralCode = null)
    {
        if (!DateOnly.TryParse(dateRaw, out var date))
            return (false, 400, "INVALID_DATE", "Fecha inválida. Usa formato YYYY-MM-DD.", null);

        if (!TimeOnly.TryParse(startTimeRaw, out var startTime))
            return (false, 400, "INVALID_TIME", "Hora inválida. Usa formato HH:mm.", null);

        CustomerAccount? linkedCustomer = null;
        if (customerAccountId.HasValue)
        {
            linkedCustomer = await _db.CustomerAccounts
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == customerAccountId.Value && c.BusinessId == business.Id && c.IsActive);
        }

        var cleanName = string.IsNullOrWhiteSpace(clientName) ? (linkedCustomer?.FullName ?? string.Empty).Trim() : clientName.Trim();
        var cleanPhone = string.IsNullOrWhiteSpace(clientPhone) ? (linkedCustomer?.Phone ?? string.Empty).Trim() : clientPhone.Trim();
        if (string.IsNullOrWhiteSpace(cleanName) || cleanPhone.Count(char.IsDigit) < 6)
            return (false, 400, "VALIDATION", "Ingresa un nombre y teléfono de contacto válidos.", null);

        Guid? referredById = null;
        if (!string.IsNullOrWhiteSpace(referralCode))
        {
            var normalizedRef = referralCode.Trim().ToUpperInvariant();
            var referrer = await _db.CustomerAccounts
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.BusinessId == business.Id && c.ReferralCode == normalizedRef && c.IsActive);

            if (referrer is null)
                return (false, 400, "INVALID_REFERRAL", "El código de acompañante/referido no existe en este negocio.", null);

            var clientDigits = new string(cleanPhone.Where(char.IsDigit).ToArray());
            var refDigits = new string((referrer.Phone ?? string.Empty).Where(char.IsDigit).ToArray());
            if ((linkedCustomer is not null && referrer.Id == linkedCustomer.Id) ||
                (!string.IsNullOrEmpty(clientDigits) && clientDigits == refDigits))
                return (false, 400, "SELF_REFERRAL", "No puedes usar tu propio código de referido.", null);

            referredById = referrer.Id;
        }

        var service = await _db.Services
            .FirstOrDefaultAsync(s => s.Id == serviceId && s.BusinessId == business.Id && (isAdmin || s.IsActive));
        if (service is null)
            return (false, 404, "SERVICE_NOT_FOUND", "El servicio seleccionado no está disponible.", null);

        // Servicios extra opcionales
        var extras = new List<ServiceItem>();
        if (extraServiceIds is { Count: > 0 } && service.AllowExtraAddons)
        {
            var distinctIds = extraServiceIds.Where(id => id != service.Id).Distinct().ToList();
            extras = await _db.Services
                .Where(s => s.BusinessId == business.Id && s.IsActive && s.IsExtra && distinctIds.Contains(s.Id))
                .ToListAsync();
        }

        var lockKey = $"{business.Id}:{date:yyyy-MM-dd}";
        var gate = BookingLocks.GetOrAdd(lockKey, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync();

        try
        {
            var activeStaff = await _db.StaffMembers
                .Where(s => s.BusinessId == business.Id && s.IsActive)
                .OrderBy(s => s.SortOrder)
                .ToListAsync();

            if (activeStaff.Count == 0)
                return (false, 409, "NO_STAFF", "Este negocio aún no tiene profesionales activos configurados.", null);

            // Cargar bloqueos y reservas activas de ese día para el negocio
            var dayBlocks = await _db.ScheduleBlocks
                .Where(b => b.BusinessId == business.Id && b.Date == date)
                .ToListAsync();

            var dayBookings = await _db.Bookings
                .Where(b => b.BusinessId == business.Id && b.Date == date && b.Status != BookingStatuses.Cancelled)
                .ToListAsync();

            if (!isAdmin)
            {
                // Regla: el cliente no puede sacar otra cita hasta que pase el día de su cita activa
                var today = CampaignService.Today(business);
                var cleanPhoneDigits = new string(cleanPhone.Where(char.IsDigit).ToArray());

                var upcomingBusinessBookings = await _db.Bookings
                    .AsNoTracking()
                    .Where(b => b.BusinessId == business.Id
                                && b.Status != BookingStatuses.Cancelled
                                && b.Date >= today)
                    .OrderBy(b => b.Date)
                    .ThenBy(b => b.StartTime)
                    .ToListAsync();

                var existingActive = upcomingBusinessBookings.FirstOrDefault(b =>
                    (linkedCustomer is not null && b.CustomerAccountId == linkedCustomer.Id) ||
                    (!string.IsNullOrEmpty(cleanPhoneDigits) &&
                     new string((b.ClientPhone ?? string.Empty).Where(char.IsDigit).ToArray()) == cleanPhoneDigits));

                if (existingActive is not null)
                {
                    return (
                        false,
                        409,
                        "ACTIVE_BOOKING_EXISTS",
                        $"Ya tienes una cita activa para el {existingActive.Date:dd/MM/yyyy} a las {existingActive.StartTime:HH:mm} (#{existingActive.Code}). Podrás reservar otra una vez que pase ese día.",
                        ScheduleHelpers.ToBookingDto(existingActive)
                    );
                }

                var businessClosedAllDay = dayBlocks.Any(b => b.StaffMemberId == null && b.StartTime == null);
                if (businessClosedAllDay)
                    return (false, 409, "DAY_CLOSED", "El negocio está cerrado en la fecha seleccionada.", null);

                var businessHourBlocked = dayBlocks.Any(b => b.StaffMemberId == null && b.StartTime == startTime);
                if (businessHourBlocked)
                    return (false, 409, "SLOT_TAKEN", "Ese horario está bloqueado. Por favor elige otro.", null);
            }

            List<StaffMember> candidateStaff;
            if (requestedStaffId.HasValue)
            {
                var found = activeStaff.FirstOrDefault(s => s.Id == requestedStaffId.Value);
                if (found is null)
                    return (false, 404, "STAFF_NOT_FOUND", "El profesional seleccionado no está disponible.", null);
                candidateStaff = new List<StaffMember> { found };
            }
            else
            {
                // Si el cliente elige "Cualquier disponible", probar en orden de prioridad
                candidateStaff = activeStaff;
            }

            StaffMember? chosenStaff = null;
            foreach (var staff in candidateStaff)
            {
                var eff = ScheduleHelpers.GetEffectiveSchedule(business, staff);

                if (!isAdmin)
                {
                    if (!eff.WorkDays.Contains((int)date.DayOfWeek))
                        continue;

                    var validSlots = ScheduleHelpers.GenerateSlots(eff, business.SlotIntervalMinutes);
                    if (!validSlots.Contains(startTime))
                        continue;

                    var staffBlocked = dayBlocks.Any(b =>
                        b.StaffMemberId == staff.Id && (b.StartTime == null || b.StartTime == startTime));
                    if (staffBlocked)
                        continue;
                }

                var alreadyBooked = dayBookings.Any(b => b.StaffMemberId == staff.Id && b.StartTime == startTime);
                if (alreadyBooked)
                    continue;

                chosenStaff = staff;
                break;
            }

            if (chosenStaff is null)
            {
                var msg = requestedStaffId.HasValue
                    ? "Ese horario ya está ocupado o no disponible para el profesional seleccionado."
                    : "No quedan profesionales disponibles en ese horario. Por favor elige otra hora.";
                return (false, 409, "SLOT_TAKEN", msg, null);
            }

            var totalPrice = service.Price + extras.Sum(e => e.Price);
            var totalDuration = service.DurationMinutes + extras.Sum(e => e.DurationMinutes);
            var extrasSummary = extras.Count > 0 ? string.Join(", ", extras.Select(e => e.Name)) : null;
            var serviceSnapshot = extras.Count > 0 ? $"{service.Name} + {extrasSummary}" : service.Name;

            var prefix = new string(business.Slug.Where(char.IsLetterOrDigit).Take(4).ToArray()).ToUpperInvariant();
            if (string.IsNullOrEmpty(prefix)) prefix = "CITA";
            var code = $"{prefix}-{Random.Shared.Next(1000, 9999)}";

            var status = isAdmin && !string.IsNullOrWhiteSpace(initialStatus) && BookingStatuses.All.Contains(initialStatus)
                ? initialStatus.ToLowerInvariant()
                : (isAdmin ? BookingStatuses.Confirmed : BookingStatuses.Pending);

            var booking = new Booking
            {
                BusinessId = business.Id,
                StaffMemberId = chosenStaff.Id,
                ServiceItemId = service.Id,
                CustomerAccountId = linkedCustomer?.Id,
                ReferredByCustomerId = referredById,
                Code = code,
                Date = date,
                StartTime = startTime,
                EndTime = startTime.AddMinutes(totalDuration),
                ServiceNameSnapshot = serviceSnapshot,
                ExtrasSummary = extrasSummary,
                TotalPrice = totalPrice,
                Currency = business.Currency,
                DurationMinutes = totalDuration,
                StaffNameSnapshot = chosenStaff.Name,
                ClientName = cleanName,
                ClientPhone = cleanPhone,
                Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim(),
                Status = status,
                CreatedAtUtc = DateTime.UtcNow,
            };

            _db.Bookings.Add(booking);
            await _db.SaveChangesAsync();

            return (true, 201, null, null, ScheduleHelpers.ToBookingDto(booking));
        }
        catch (DbUpdateException)
        {
            return (false, 409, "SLOT_TAKEN", "Ese horario acaba de ser reservado por otro cliente. Elige otra hora.", null);
        }
        finally
        {
            gate.Release();
        }
    }
}
