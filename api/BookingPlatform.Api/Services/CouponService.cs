using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using BookingPlatform.Api.Data;
using BookingPlatform.Api.DTOs;
using BookingPlatform.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Services;

/// <summary>
/// Servicio general de almacén de cupones por cuenta, emisión automática por referidos,
/// generación/verificación de QR únicos firmados con HMAC-SHA256, canje atómico y
/// auditoría con detección automática de movimientos extraños.
/// </summary>
public class CouponService
{
    private readonly AppDbContext _db;
    private readonly string _hmacSecret;

    private static readonly char[] CodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".ToCharArray();
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> RedeemLocks = new();

    public CouponService(AppDbContext db, IConfiguration config)
    {
        _db = db;
        _hmacSecret = (config["Jwt:SecretKey"] ?? "BookingPlatformDefaultCouponSecret2026!") + ":COUPON_QR_V1";
    }

    public async Task<CouponSettings> GetOrCreateSettingsAsync(Guid businessId)
    {
        var settings = await _db.CouponSettings.FirstOrDefaultAsync(x => x.BusinessId == businessId);
        if (settings is not null) return settings;

        settings = new CouponSettings
        {
            BusinessId = businessId,
            ReferralCouponsEnabled = true,
            ReferrerDiscountPercent = 15,
            ReferredDiscountPercent = 15,
            DefaultValidityDays = 60,
            UpdatedAtUtc = DateTime.UtcNow,
        };
        _db.CouponSettings.Add(settings);
        await _db.SaveChangesAsync();
        return settings;
    }

    public async Task<CouponSettingsDto> UpdateSettingsAsync(
        Guid businessId,
        UpdateCouponSettingsRequest req,
        Guid? actorUserId,
        string actorName,
        string ipAddress)
    {
        var settings = await GetOrCreateSettingsAsync(businessId);
        var prevRef = settings.ReferrerDiscountPercent;
        var prevInv = settings.ReferredDiscountPercent;
        var prevEnabled = settings.ReferralCouponsEnabled;

        settings.ReferralCouponsEnabled = req.ReferralCouponsEnabled;
        settings.ReferrerDiscountPercent = Math.Clamp(req.ReferrerDiscountPercent, 1, 100);
        settings.ReferredDiscountPercent = Math.Clamp(req.ReferredDiscountPercent, 1, 100);
        settings.DefaultValidityDays = Math.Clamp(req.DefaultValidityDays, 0, 365);
        settings.UpdatedAtUtc = DateTime.UtcNow;

        var suspicious = settings.ReferrerDiscountPercent >= 80 || settings.ReferredDiscountPercent >= 80;
        var anomaly = suspicious
            ? $"Configuración de descuento por referido inusualmente alta ({settings.ReferrerDiscountPercent}% / {settings.ReferredDiscountPercent}%)."
            : null;

        AddMovement(
            businessId: businessId,
            couponId: null,
            couponCode: "CONFIG",
            customerId: null,
            customerName: "Ajustes del negocio",
            movementType: CouponMovementTypes.SettingsUpdated,
            discountValue: settings.ReferrerDiscountPercent,
            actorType: "admin",
            actorUserId: actorUserId,
            actorName: actorName,
            details: $"Referidos {(prevEnabled ? "ON" : "OFF")}→{(settings.ReferralCouponsEnabled ? "ON" : "OFF")}, Quien invita {prevRef}%→{settings.ReferrerDiscountPercent}%, Referido {prevInv}%→{settings.ReferredDiscountPercent}%, Vigencia {settings.DefaultValidityDays}d.",
            ipAddress: ipAddress,
            isSuspicious: suspicious,
            severity: suspicious ? "warning" : "info",
            anomalyReason: anomaly
        );

        await _db.SaveChangesAsync();
        return ToSettingsDto(settings);
    }

    /// <summary>
    /// Valida antes de crear una cuenta nueva que el código de referido sea elegible:
    /// - Solo aplica a clientes verdaderamente nuevos (sin cuenta existente con ese teléfono ni citas previas).
    /// - Bloquea auto-referidos y teléfonos ya premiados, registrando alerta sospechosa en auditoría.
    /// </summary>
    public async Task<(bool Ok, string? Error)> ValidateNewAccountReferralEligibilityAsync(
        Guid businessId,
        string referralCode,
        string emailRaw,
        string phoneRaw,
        string displayName,
        string ipAddress)
    {
        var normalizedCode = (referralCode ?? string.Empty).Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(normalizedCode))
            return (true, null);

        var referrer = await _db.CustomerAccounts
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.BusinessId == businessId && c.ReferralCode == normalizedCode && c.IsActive);

        if (referrer is null)
            return (false, "El código de referido ingresado no existe en este negocio.");

        var email = (emailRaw ?? string.Empty).Trim().ToLowerInvariant();
        var phoneDigits = NormalizePhoneDigits(phoneRaw);
        var referrerDigits = NormalizePhoneDigits(referrer.Phone);

        // 1. Auto-referido (mismo correo o mismo teléfono que el invitador)
        var isSelf =
            string.Equals(email, referrer.Email, StringComparison.OrdinalIgnoreCase) ||
            (!string.IsNullOrEmpty(phoneDigits) && !string.IsNullOrEmpty(referrerDigits) && phoneDigits == referrerDigits);
        if (isSelf)
        {
            AddMovement(
                businessId: businessId,
                couponId: null,
                couponCode: normalizedCode,
                customerId: referrer.Id,
                customerName: displayName,
                movementType: CouponMovementTypes.ReferralBlockedSuspicious,
                discountValue: null,
                actorType: "customer",
                actorUserId: referrer.Id,
                actorName: displayName,
                details: $"Intento de auto-referido bloqueado al registrar cuenta con código {normalizedCode}.",
                ipAddress: ipAddress,
                isSuspicious: true,
                severity: "warning",
                anomalyReason: "Intento de auto-referido detectado al crear cuenta."
            );
            await _db.SaveChangesAsync();
            return (false, "No puedes usar tu propio código de referido.");
        }

        if (!string.IsNullOrEmpty(phoneDigits))
        {
            // 2. El teléfono ya pertenece a una cuenta existente (quienes ya tienen cuenta no pueden ser referidos)
            var existingAccountPhones = await _db.CustomerAccounts
                .AsNoTracking()
                .Where(c => c.BusinessId == businessId)
                .Select(c => new { c.Id, c.FullName, c.Phone })
                .ToListAsync();

            var phoneOwner = existingAccountPhones.FirstOrDefault(c => NormalizePhoneDigits(c.Phone) == phoneDigits);
            if (phoneOwner is not null)
            {
                AddMovement(
                    businessId: businessId,
                    couponId: null,
                    couponCode: normalizedCode,
                    customerId: phoneOwner.Id,
                    customerName: displayName,
                    movementType: CouponMovementTypes.ReferralBlockedSuspicious,
                    discountValue: null,
                    actorType: "customer",
                    actorUserId: phoneOwner.Id,
                    actorName: displayName,
                    details: $"Registro con código {normalizedCode} bloqueado: el teléfono ya pertenece a la cuenta existente de {phoneOwner.FullName}.",
                    ipAddress: ipAddress,
                    isSuspicious: true,
                    severity: "warning",
                    anomalyReason: "Intento de usar código de referido con un teléfono que ya tiene cuenta creada."
                );
                await _db.SaveChangesAsync();
                return (false, "Este teléfono ya pertenece a una cuenta existente. Quienes ya tienen cuenta no pueden usar un código de referido.");
            }

            // 3. El teléfono ya tiene citas previas en la barbería (cliente existente, no nuevo)
            var existingBookingPhones = await _db.Bookings
                .AsNoTracking()
                .Where(b => b.BusinessId == businessId && b.Status != BookingStatuses.Cancelled)
                .Select(b => b.ClientPhone)
                .ToListAsync();

            var alreadyVisited = existingBookingPhones.Any(p => NormalizePhoneDigits(p) == phoneDigits);
            if (alreadyVisited)
            {
                AddMovement(
                    businessId: businessId,
                    couponId: null,
                    couponCode: normalizedCode,
                    customerId: null,
                    customerName: displayName,
                    movementType: CouponMovementTypes.ReferralBlockedSuspicious,
                    discountValue: null,
                    actorType: "customer",
                    actorUserId: null,
                    actorName: displayName,
                    details: $"Registro con código {normalizedCode} bloqueado: el teléfono ya tiene citas registradas en la barbería.",
                    ipAddress: ipAddress,
                    isSuspicious: true,
                    severity: "warning",
                    anomalyReason: "Intento de usar código de referido con un teléfono que ya había visitado la barbería."
                );
                await _db.SaveChangesAsync();
                return (false, "Este teléfono ya tiene citas registradas en la barbería. El código de referido es solo para clientes nuevos (borra el código si solo deseas crear tu cuenta).");
            }

            // 4. Teléfono ya premiado anteriormente por referido
            var phoneAlreadyGranted = await _db.CouponReferralGrants
                .AsNoTracking()
                .AnyAsync(g => g.BusinessId == businessId && g.ReferredPhoneDigits == phoneDigits);
            if (phoneAlreadyGranted)
            {
                AddMovement(
                    businessId: businessId,
                    couponId: null,
                    couponCode: normalizedCode,
                    customerId: null,
                    customerName: displayName,
                    movementType: CouponMovementTypes.ReferralBlockedSuspicious,
                    discountValue: null,
                    actorType: "customer",
                    actorUserId: null,
                    actorName: displayName,
                    details: $"Registro con código {normalizedCode} bloqueado: el teléfono ya recibió un cupón de referido anteriormente.",
                    ipAddress: ipAddress,
                    isSuspicious: true,
                    severity: "warning",
                    anomalyReason: "Intento repetido de reclamar cupón de referido con un teléfono ya premiado."
                );
                await _db.SaveChangesAsync();
                return (false, "Este teléfono ya recibió un cupón de referido anteriormente (borra el código si solo deseas crear tu cuenta).");
            }
        }

        return (true, null);
    }

    /// <summary>
    /// Emite automáticamente un cupón para quien invitó y otro para el invitado al crear una cuenta NUEVA,
    /// bloqueando cuentas existentes, visitas previas, referidos circulares y duplicados por cuenta o teléfono.
    /// </summary>
    public async Task<(bool Issued, CustomerCouponDto? ReferrerCoupon, CustomerCouponDto? ReferredCoupon, string? Note)>
        TryIssueReferralCouponsAsync(
            Business business,
            string? referralCode,
            CustomerAccount? referredCustomer,
            string referredPhoneRaw,
            string referredDisplayName,
            string source,
            Guid? relatedBookingId,
            string ipAddress)
    {
        if (string.IsNullOrWhiteSpace(referralCode))
            return (false, null, null, null);

        // Regla estricta: los cupones de referido SOLO se otorgan al crear una cuenta nueva (nunca al reservar cita)
        if (!string.Equals(source, "register", StringComparison.OrdinalIgnoreCase) || referredCustomer is null)
            return (false, null, null, "Los códigos de referido solo aplican al crear una cuenta nueva.");

        // Defensa en profundidad: una cuenta ya creada anteriormente nunca puede reclamar un referido
        if (referredCustomer.CreatedAtUtc < DateTime.UtcNow.AddMinutes(-10))
            return (false, null, null, "Quienes ya tienen cuenta creada no pueden usar un código de referido.");

        var settings = await GetOrCreateSettingsAsync(business.Id);
        if (!settings.ReferralCouponsEnabled)
            return (false, null, null, "Los cupones automáticos por referido están desactivados.");

        var normalizedCode = referralCode.Trim().ToUpperInvariant();
        var referrer = await _db.CustomerAccounts
            .FirstOrDefaultAsync(c => c.BusinessId == business.Id && c.ReferralCode == normalizedCode && c.IsActive);

        if (referrer is null)
            return (false, null, null, "Código de referido no encontrado.");

        var referredDigits = NormalizePhoneDigits(referredPhoneRaw);
        var referrerDigits = NormalizePhoneDigits(referrer.Phone);

        // 1. Bloquear auto-referido (mismo ID, mismo teléfono o mismo correo)
        var isSelf =
            referredCustomer.Id == referrer.Id ||
            (!string.IsNullOrEmpty(referredDigits) && !string.IsNullOrEmpty(referrerDigits) && referredDigits == referrerDigits) ||
            string.Equals(referredCustomer.Email, referrer.Email, StringComparison.OrdinalIgnoreCase);

        if (isSelf)
        {
            AddMovement(
                businessId: business.Id,
                couponId: null,
                couponCode: normalizedCode,
                customerId: referredCustomer.Id,
                customerName: referredDisplayName,
                movementType: CouponMovementTypes.ReferralBlockedSuspicious,
                discountValue: null,
                actorType: "customer",
                actorUserId: referredCustomer.Id,
                actorName: referredDisplayName,
                details: $"Intento de auto-referido bloqueado usando código {normalizedCode} ({source}).",
                ipAddress: ipAddress,
                isSuspicious: true,
                severity: "warning",
                anomalyReason: "Intento de auto-referido detectado (misma cuenta, correo o teléfono)."
            );
            await _db.SaveChangesAsync();
            return (false, null, null, "No puedes usar tu propio código de referido.");
        }

        // 2. Evitar duplicado o referido circular (cuenta ya premiada, ya invitó a alguien o teléfono ya premiado)
        var alreadyGranted = await _db.CouponReferralGrants.AnyAsync(g =>
            g.BusinessId == business.Id &&
            (g.ReferredCustomerId == referredCustomer.Id ||
             g.ReferrerCustomerId == referredCustomer.Id ||
             (!string.IsNullOrEmpty(referredDigits) && g.ReferredPhoneDigits == referredDigits)));

        if (alreadyGranted)
        {
            AddMovement(
                businessId: business.Id,
                couponId: null,
                couponCode: normalizedCode,
                customerId: referredCustomer.Id,
                customerName: referredDisplayName,
                movementType: CouponMovementTypes.ReferralBlockedSuspicious,
                discountValue: null,
                actorType: "customer",
                actorUserId: referredCustomer.Id,
                actorName: referredDisplayName,
                details: $"Se bloqueó cupón duplicado o circular de referido con código {normalizedCode} (cuenta o teléfono no elegibles).",
                ipAddress: ipAddress,
                isSuspicious: true,
                severity: "warning",
                anomalyReason: "Intento repetido o circular de obtener cupón de referido con una cuenta o teléfono ya premiado."
            );
            await _db.SaveChangesAsync();
            return (false, null, null, "Esta cuenta o teléfono ya participó en el programa de referidos.");
        }

        // 2b. Bloquear si el teléfono ya pertenece a otra cuenta existente o tiene citas previas en el negocio
        if (!string.IsNullOrEmpty(referredDigits))
        {
            var otherAccountPhones = await _db.CustomerAccounts
                .AsNoTracking()
                .Where(c => c.BusinessId == business.Id && c.Id != referredCustomer.Id)
                .Select(c => c.Phone)
                .ToListAsync();

            var priorBookingPhones = await _db.Bookings
                .AsNoTracking()
                .Where(b => b.BusinessId == business.Id && b.Status != BookingStatuses.Cancelled)
                .Select(b => new { b.CustomerAccountId, b.ClientPhone })
                .ToListAsync();

            var duplicateAccountPhone = otherAccountPhones.Any(p => NormalizePhoneDigits(p) == referredDigits);
            var hadPriorBooking = priorBookingPhones.Any(b =>
                b.CustomerAccountId == referredCustomer.Id ||
                NormalizePhoneDigits(b.ClientPhone) == referredDigits);

            if (duplicateAccountPhone || hadPriorBooking)
            {
                var blockMsg = duplicateAccountPhone
                    ? "Intento de reclamar referido con un teléfono que ya tiene otra cuenta registrada."
                    : "Intento de reclamar referido con un cliente que ya tenía citas previas en la barbería.";

                AddMovement(
                    businessId: business.Id,
                    couponId: null,
                    couponCode: normalizedCode,
                    customerId: referredCustomer.Id,
                    customerName: referredDisplayName,
                    movementType: CouponMovementTypes.ReferralBlockedSuspicious,
                    discountValue: null,
                    actorType: "customer",
                    actorUserId: referredCustomer.Id,
                    actorName: referredDisplayName,
                    details: $"Cupón de referido bloqueado ({normalizedCode}): {blockMsg}",
                    ipAddress: ipAddress,
                    isSuspicious: true,
                    severity: "warning",
                    anomalyReason: blockMsg
                );
                await _db.SaveChangesAsync();
                return (false, null, null, blockMsg);
            }
        }

        // 3. Detectar ráfaga inusual de referidos (mismo invitador o misma IP en últimas 24 h)
        var last24h = DateTime.UtcNow.AddHours(-24);
        var inviterRecentCount = await _db.CouponReferralGrants
            .CountAsync(g => g.BusinessId == business.Id && g.ReferrerCustomerId == referrer.Id && g.CreatedAtUtc >= last24h);
        var ipRecentCount = string.IsNullOrWhiteSpace(ipAddress)
            ? 0
            : await _db.CouponMovements.CountAsync(m =>
                m.BusinessId == business.Id &&
                m.MovementType == CouponMovementTypes.IssuedReferralInvited &&
                m.IpAddress == ipAddress &&
                m.CreatedAtUtc >= last24h);

        var burstAnomaly = (inviterRecentCount >= 2 || ipRecentCount >= 2);
        string? anomalyReason = null;
        if (inviterRecentCount >= 2 && ipRecentCount >= 2)
            anomalyReason = $"Ráfaga sospechosa: {referrer.FullName} acumula {inviterRecentCount + 1} referidos en 24h y coinciden múltiples registros desde la misma IP ({ipAddress}).";
        else if (inviterRecentCount >= 2)
            anomalyReason = $"Actividad inusual: {referrer.FullName} registra {inviterRecentCount + 1} referidos nuevos en menos de 24 horas.";
        else if (ipRecentCount >= 2)
            anomalyReason = $"Múltiples referidos ({ipRecentCount + 1}) originados desde la misma dirección IP ({ipAddress}) en 24 horas.";

        DateTime? expiresAt = settings.DefaultValidityDays > 0
            ? DateTime.UtcNow.AddDays(settings.DefaultValidityDays)
            : null;

        // 4. Emitir cupón único INMEDIATO únicamente para EL REFERIDO que se registra por primera vez.
        //    El invitador recibirá su cupón automáticamente cuando el referido complete su PRIMERA cita.
        var referredCoupon = await CreateCouponEntityAsync(
            business: business,
            customerAccountId: referredCustomer.Id,
            title: "Cupón de bienvenida por referido",
            description: $"{settings.ReferredDiscountPercent}% de descuento por unirte invitado por {referrer.FullName}.",
            discountValue: settings.ReferredDiscountPercent,
            sourceType: CouponSourceTypes.ReferralInvited,
            relatedCustomerAccountId: referrer.Id,
            relatedBookingId: relatedBookingId,
            expiresAtUtc: expiresAt
        );
        _db.CustomerCoupons.Add(referredCoupon);

        AddMovement(
            businessId: business.Id,
            couponId: referredCoupon.Id,
            couponCode: referredCoupon.Code,
            customerId: referredCustomer.Id,
            customerName: referredCustomer.FullName,
            movementType: CouponMovementTypes.IssuedReferralInvited,
            discountValue: referredCoupon.DiscountValue,
            actorType: "system",
            actorUserId: referrer.Id,
            actorName: "Sistema (Referidos)",
            details: $"Cupón de bienvenida ({settings.ReferredDiscountPercent}%) acreditado a {referredCustomer.FullName} por invitación de {referrer.FullName}. El cupón de {referrer.FullName} quedará pendiente hasta que {referredCustomer.FullName} complete su primera cita.",
            ipAddress: ipAddress,
            isSuspicious: burstAnomaly,
            severity: burstAnomaly ? "warning" : "info",
            anomalyReason: anomalyReason
        );

        _db.CouponReferralGrants.Add(new CouponReferralGrant
        {
            BusinessId = business.Id,
            ReferrerCustomerId = referrer.Id,
            ReferredCustomerId = referredCustomer.Id,
            ReferredPhoneDigits = referredDigits,
            ReferrerCouponId = null, // Pendiente hasta que el referido complete su primera cita
            ReferredCouponId = referredCoupon.Id,
            Source = source,
            CreatedAtUtc = DateTime.UtcNow,
        });

        await _db.SaveChangesAsync();

        return (
            true,
            null,
            ToCouponDto(referredCoupon),
            null
        );
    }

    /// <summary>
    /// Desbloquea y emite automáticamente el cupón de QUIEN INVITÓ cuando su cliente referido
    /// completa su primera cita (Status == Completed). Idempotente y protegido contra concurrencia.
    /// </summary>
    public async Task<CustomerCouponDto?> TryUnlockInviterReferralCouponOnCompletedBookingAsync(
        Business business,
        Booking completedBooking,
        string ipAddress = "")
    {
        if (completedBooking.Status != BookingStatuses.Completed)
            return null;

        var bookingDigits = NormalizePhoneDigits(completedBooking.ClientPhone);
        var pendingGrant = await _db.CouponReferralGrants
            .FirstOrDefaultAsync(g =>
                g.BusinessId == business.Id &&
                g.ReferrerCouponId == null &&
                ((completedBooking.CustomerAccountId != null && g.ReferredCustomerId == completedBooking.CustomerAccountId) ||
                 (!string.IsNullOrEmpty(bookingDigits) && g.ReferredPhoneDigits == bookingDigits)));

        if (pendingGrant is null)
            return null;

        var gate = RedeemLocks.GetOrAdd($"ref_unlock:{pendingGrant.Id}", _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync();
        try
        {
            // Re-verificar dentro del lock para evitar doble emisión concurrente
            var grant = await _db.CouponReferralGrants
                .FirstOrDefaultAsync(g => g.Id == pendingGrant.Id && g.BusinessId == business.Id);
            if (grant is null || grant.ReferrerCouponId.HasValue)
                return null;

            var referrer = await _db.CustomerAccounts
                .FirstOrDefaultAsync(c => c.Id == grant.ReferrerCustomerId && c.BusinessId == business.Id && c.IsActive);
            if (referrer is null)
                return null;

            string referredName = completedBooking.ClientName;
            if (grant.ReferredCustomerId.HasValue)
            {
                var refAccount = await _db.CustomerAccounts.AsNoTracking()
                    .FirstOrDefaultAsync(c => c.Id == grant.ReferredCustomerId.Value && c.BusinessId == business.Id);
                if (refAccount is not null && !string.IsNullOrWhiteSpace(refAccount.FullName))
                    referredName = refAccount.FullName;
            }
            if (string.IsNullOrWhiteSpace(referredName)) referredName = "tu invitado";

            var settings = await GetOrCreateSettingsAsync(business.Id);
            DateTime? expiresAt = settings.DefaultValidityDays > 0
                ? DateTime.UtcNow.AddDays(settings.DefaultValidityDays)
                : null;

            var inviterCoupon = await CreateCouponEntityAsync(
                business: business,
                customerAccountId: referrer.Id,
                title: $"Cupón por invitar a {referredName}",
                description: $"{settings.ReferrerDiscountPercent}% de descuento desbloqueado porque {referredName} completó su primera cita.",
                discountValue: settings.ReferrerDiscountPercent,
                sourceType: CouponSourceTypes.ReferralInviter,
                relatedCustomerAccountId: grant.ReferredCustomerId,
                relatedBookingId: completedBooking.Id,
                expiresAtUtc: expiresAt
            );

            _db.CustomerCoupons.Add(inviterCoupon);
            grant.ReferrerCouponId = inviterCoupon.Id;

            AddMovement(
                businessId: business.Id,
                couponId: inviterCoupon.Id,
                couponCode: inviterCoupon.Code,
                customerId: referrer.Id,
                customerName: referrer.FullName,
                movementType: CouponMovementTypes.IssuedReferralInviter,
                discountValue: inviterCoupon.DiscountValue,
                actorType: "system",
                actorUserId: grant.ReferredCustomerId,
                actorName: "Sistema (Referidos)",
                details: $"Cupón automático ({settings.ReferrerDiscountPercent}%) acreditado a {referrer.FullName} porque su referido {referredName} completó su primera cita (#{completedBooking.Code}).",
                ipAddress: ipAddress,
                isSuspicious: false,
                severity: "info",
                anomalyReason: null
            );

            await _db.SaveChangesAsync();
            return ToCouponDto(inviterCoupon);
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>
    /// Emisión manual general de un cupón a cualquier cuenta (promoción, cortesía, VIP, compensación).
    /// </summary>
    public async Task<(bool Ok, string? Error, CustomerCouponDto? Coupon)> IssueManualCouponAsync(
        Business business,
        IssueManualCouponRequest req,
        Guid? actorUserId,
        string actorName,
        string ipAddress)
    {
        var customer = await _db.CustomerAccounts
            .FirstOrDefaultAsync(c => c.Id == req.CustomerAccountId && c.BusinessId == business.Id && c.IsActive);
        if (customer is null)
            return (false, "La cuenta de cliente no existe en este negocio.", null);

        var pct = Math.Round(req.DiscountPercent, 2);
        if (pct <= 0 || pct > 100)
            return (false, "El porcentaje de descuento debe estar entre 1% y 100%.", null);

        var settings = await GetOrCreateSettingsAsync(business.Id);
        var validityDays = req.ValidityDays.HasValue
            ? Math.Clamp(req.ValidityDays.Value, 0, 365)
            : settings.DefaultValidityDays;
        DateTime? expiresAt = validityDays > 0 ? DateTime.UtcNow.AddDays(validityDays) : null;

        var title = string.IsNullOrWhiteSpace(req.Title) ? $"Cupón {pct:0.##}% de descuento" : req.Title.Trim();
        var desc = string.IsNullOrWhiteSpace(req.Description)
            ? $"Cupón emitido por el administrador ({pct:0.##}% OFF)."
            : req.Description.Trim();

        var coupon = await CreateCouponEntityAsync(
            business: business,
            customerAccountId: customer.Id,
            title: title,
            description: desc,
            discountValue: pct,
            sourceType: CouponSourceTypes.AdminManual,
            relatedCustomerAccountId: null,
            relatedBookingId: null,
            expiresAtUtc: expiresAt
        );
        _db.CustomerCoupons.Add(coupon);

        // Detectar anomalía si descuento >= 80% o más de 4 cupones manuales en 24h al mismo cliente
        var last24h = DateTime.UtcNow.AddHours(-24);
        var recentManualCount = await _db.CustomerCoupons.CountAsync(c =>
            c.BusinessId == business.Id &&
            c.CustomerAccountId == customer.Id &&
            c.SourceType == CouponSourceTypes.AdminManual &&
            c.CreatedAtUtc >= last24h);

        var isSuspicious = pct >= 80 || recentManualCount >= 3;
        string? anomaly = null;
        if (pct >= 80)
            anomaly = $"Cupón manual emitido con descuento inusualmente alto ({pct:0.##}%).";
        else if (recentManualCount >= 3)
            anomaly = $"Se emitieron {recentManualCount + 1} cupones manuales al mismo cliente en 24 horas.";

        AddMovement(
            businessId: business.Id,
            couponId: coupon.Id,
            couponCode: coupon.Code,
            customerId: customer.Id,
            customerName: customer.FullName,
            movementType: CouponMovementTypes.IssuedManual,
            discountValue: pct,
            actorType: "admin",
            actorUserId: actorUserId,
            actorName: actorName,
            details: $"Cupón manual '{title}' ({pct:0.##}%) emitido para {customer.FullName}.",
            ipAddress: ipAddress,
            isSuspicious: isSuspicious,
            severity: isSuspicious ? "warning" : "info",
            anomalyReason: anomaly
        );

        await _db.SaveChangesAsync();
        return (true, null, ToCouponDto(coupon));
    }

    /// <summary>
    /// Evalúa y emite automáticamente los cupones QR de la Tarjeta de Puntos (10 Cortes):
    /// - Corte #5 de cada ciclo: cupón de regalo por el % configurado por el admin (MidMilestonePercent).
    /// - Corte #10 de cada ciclo: cupón de 100% OFF (1 corte gratis).
    /// Usa LoyaltyMilestoneGrants para evitar duplicados aunque el admin reste y vuelva a sumar puntos.
    /// </summary>
    public async Task<List<CustomerCouponDto>> EnsureLoyaltyMilestoneCouponsAsync(
        Business business,
        Campaign campaign,
        CustomerAccount customer,
        int netScore,
        Guid? relatedBookingId = null,
        string ipAddress = "")
    {
        var minted = new List<CustomerCouponDto>();
        if (netScore < 5) return minted;

        var settings = await GetOrCreateSettingsAsync(business.Id);
        var midValidityDays = Math.Clamp(campaign.MidMilestoneValidityDays, 0, 365);
        DateTime? midExpiresAt = midValidityDays > 0
            ? DateTime.UtcNow.AddDays(midValidityDays)
            : null;
        DateTime? finalExpiresAt = settings.DefaultValidityDays > 0
            ? DateTime.UtcNow.AddDays(settings.DefaultValidityDays)
            : null;

        var existingGrants = await _db.LoyaltyMilestoneGrants
            .Where(g => g.BusinessId == business.Id && g.CampaignId == campaign.Id && g.CustomerAccountId == customer.Id)
            .Select(g => new { g.CycleNumber, g.MilestoneStep })
            .ToListAsync();

        var grantedSet = existingGrants
            .Select(g => (g.CycleNumber, g.MilestoneStep))
            .ToHashSet();

        var maxCycle = ((netScore - 1) / 10) + 1;
        var midPct = Math.Clamp(campaign.MidMilestonePercent > 0 ? campaign.MidMilestonePercent : 20, 1, 100);
        var changed = false;

        for (var cycle = 1; cycle <= maxCycle; cycle++)
        {
            var step5Threshold = (cycle - 1) * 10 + 5;
            if (netScore >= step5Threshold && !grantedSet.Contains((cycle, 5)))
            {
                var coupon = await CreateCouponEntityAsync(
                    business: business,
                    customerAccountId: customer.Id,
                    title: $"Cupón Regalo · Corte #5 ({midPct}% OFF)",
                    description: $"{midPct}% de descuento automático por alcanzar 5 cortes en la Tarjeta de Puntos (Ciclo {cycle}).",
                    discountValue: midPct,
                    sourceType: CouponSourceTypes.Campaign,
                    relatedCustomerAccountId: null,
                    relatedBookingId: relatedBookingId,
                    expiresAtUtc: midExpiresAt
                );
                _db.CustomerCoupons.Add(coupon);
                _db.LoyaltyMilestoneGrants.Add(new LoyaltyMilestoneGrant
                {
                    BusinessId = business.Id,
                    CampaignId = campaign.Id,
                    CustomerAccountId = customer.Id,
                    CycleNumber = cycle,
                    MilestoneStep = 5,
                    CouponId = coupon.Id,
                    DiscountPercent = midPct,
                    CreatedAtUtc = DateTime.UtcNow,
                });
                AddMovement(
                    businessId: business.Id,
                    couponId: coupon.Id,
                    couponCode: coupon.Code,
                    customerId: customer.Id,
                    customerName: customer.FullName,
                    movementType: CouponMovementTypes.IssuedLoyaltyMilestone,
                    discountValue: midPct,
                    actorType: "system",
                    actorUserId: null,
                    actorName: "Tarjeta 10 Cortes",
                    details: $"Cupón regalo automático ({midPct}% OFF, vigencia {(midValidityDays > 0 ? $"{midValidityDays} días" : "sin vencimiento")}) acreditado a {customer.FullName} al completar el corte #5 (Ciclo {cycle}).",
                    ipAddress: ipAddress,
                    isSuspicious: false,
                    severity: "info",
                    anomalyReason: null
                );
                grantedSet.Add((cycle, 5));
                minted.Add(ToCouponDto(coupon));
                changed = true;
            }

            var step10Threshold = cycle * 10;
            if (netScore >= step10Threshold && !grantedSet.Contains((cycle, 10)))
            {
                var coupon = await CreateCouponEntityAsync(
                    business: business,
                    customerAccountId: customer.Id,
                    title: "Corte Gratis · 10 Cortes Completados",
                    description: $"100% de descuento (1 corte gratis) automático por completar los 10 sellos de la Tarjeta de Puntos (Ciclo {cycle}).",
                    discountValue: 100,
                    sourceType: CouponSourceTypes.Campaign,
                    relatedCustomerAccountId: null,
                    relatedBookingId: relatedBookingId,
                    expiresAtUtc: finalExpiresAt
                );
                _db.CustomerCoupons.Add(coupon);
                _db.LoyaltyMilestoneGrants.Add(new LoyaltyMilestoneGrant
                {
                    BusinessId = business.Id,
                    CampaignId = campaign.Id,
                    CustomerAccountId = customer.Id,
                    CycleNumber = cycle,
                    MilestoneStep = 10,
                    CouponId = coupon.Id,
                    DiscountPercent = 100,
                    CreatedAtUtc = DateTime.UtcNow,
                });
                AddMovement(
                    businessId: business.Id,
                    couponId: coupon.Id,
                    couponCode: coupon.Code,
                    customerId: customer.Id,
                    customerName: customer.FullName,
                    movementType: CouponMovementTypes.IssuedLoyaltyMilestone,
                    discountValue: 100,
                    actorType: "system",
                    actorUserId: null,
                    actorName: "Tarjeta 10 Cortes",
                    details: $"Cupón de Corte Gratis (100% OFF) acreditado a {customer.FullName} al completar los 10 cortes (Ciclo {cycle}).",
                    ipAddress: ipAddress,
                    isSuspicious: false,
                    severity: "info",
                    anomalyReason: null
                );
                grantedSet.Add((cycle, 10));
                minted.Add(ToCouponDto(coupon));
                changed = true;
            }
        }

        if (changed)
        {
            await _db.SaveChangesAsync();
        }

        return minted;
    }

    /// <summary>
    /// Verifica o consume un cupón a partir del QR escaneado (o código manual).
    /// Si consume=true, lo elimina de la bolsa activa atómicamente y registra auditoría.
    /// Si es inválido, manipulado, de otro negocio o ya usado, registra alerta de movimiento extraño.
    /// </summary>
    public async Task<ScanCouponResultDto> ProcessScanAsync(
        Guid businessId,
        string rawInput,
        bool consume,
        bool isCameraScan,
        Guid? actorUserId,
        string actorName,
        string ipAddress)
    {
        var input = (rawInput ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(input))
        {
            return new ScanCouponResultDto(false, "invalid", "Escanea un código QR o ingresa el código del cupón.", false, null, null, null, null, null, null, null, null, null, null);
        }

        // Serializar por negocio+input para impedir doble canje concurrente
        var lockKey = $"{businessId}:{input.ToUpperInvariant()}";
        var gate = RedeemLocks.GetOrAdd(lockKey, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync();

        try
        {
            var upperInput = input.ToUpperInvariant();
            var coupon = await _db.CustomerCoupons
                .Include(c => c.CustomerAccount)
                .FirstOrDefaultAsync(c => c.QrToken == input || (c.BusinessId == businessId && c.Code == upperInput));

            // 1. No existe o pertenece a otro negocio -> QR falso / manipulado -> ALERTA CRÍTICA
            if (coupon is null || coupon.BusinessId != businessId)
            {
                var reason = coupon is not null
                    ? "Intento de escanear un código QR perteneciente a otro negocio."
                    : "Intento de escanear un código QR falso, manipulado o inexistente.";

                AddMovement(
                    businessId: businessId,
                    couponId: null,
                    couponCode: input.Length > 30 ? input[..30] : input,
                    customerId: null,
                    customerName: "Desconocido",
                    movementType: CouponMovementTypes.ScanRejectedInvalid,
                    discountValue: null,
                    actorType: "admin",
                    actorUserId: actorUserId,
                    actorName: actorName,
                    details: $"{reason} Entrada: {(input.Length > 60 ? input[..60] + "…" : input)}",
                    ipAddress: ipAddress,
                    isSuspicious: true,
                    severity: "critical",
                    anomalyReason: reason
                );
                await _db.SaveChangesAsync();

                return new ScanCouponResultDto(false, "invalid", reason, true, reason, null, null, null, null, null, null, null, null, null);
            }

            // 2. Validar firma criptográfica del QR si fue escaneado como token QR
            if (input == coupon.QrToken && !VerifyQrTokenSignature(coupon))
            {
                const string tamperReason = "Firma criptográfica del QR inválida: posible falsificación.";
                AddMovement(
                    businessId: businessId,
                    couponId: coupon.Id,
                    couponCode: coupon.Code,
                    customerId: coupon.CustomerAccountId,
                    customerName: coupon.CustomerAccount?.FullName ?? "Cliente",
                    movementType: CouponMovementTypes.ScanRejectedInvalid,
                    discountValue: coupon.DiscountValue,
                    actorType: "admin",
                    actorUserId: actorUserId,
                    actorName: actorName,
                    details: tamperReason,
                    ipAddress: ipAddress,
                    isSuspicious: true,
                    severity: "critical",
                    anomalyReason: tamperReason
                );
                await _db.SaveChangesAsync();

                return new ScanCouponResultDto(false, "invalid", tamperReason, true, tamperReason, coupon.Id, coupon.Code, coupon.Title, coupon.DiscountValue, coupon.DiscountType, coupon.CustomerAccount?.FullName, coupon.CustomerAccount?.Phone, coupon.ExpiresAtUtc, coupon.RedeemedAtUtc);
            }

            var ownerName = coupon.CustomerAccount?.FullName ?? "Cliente";
            var ownerPhone = coupon.CustomerAccount?.Phone ?? string.Empty;

            // 3. Ya fue consumido anteriormente -> ALERTA CRÍTICA DE REUTILIZACIÓN
            if (coupon.Status == CouponStatuses.Redeemed)
            {
                var usedAtStr = coupon.RedeemedAtUtc?.ToString("dd/MM/yyyy HH:mm") ?? "anteriormente";
                var usedReason = $"Intento de reutilizar el cupón #{coupon.Code} (ya consumido el {usedAtStr} UTC).";

                AddMovement(
                    businessId: businessId,
                    couponId: coupon.Id,
                    couponCode: coupon.Code,
                    customerId: coupon.CustomerAccountId,
                    customerName: ownerName,
                    movementType: CouponMovementTypes.ScanRejectedUsed,
                    discountValue: coupon.DiscountValue,
                    actorType: "admin",
                    actorUserId: actorUserId,
                    actorName: actorName,
                    details: usedReason,
                    ipAddress: ipAddress,
                    isSuspicious: true,
                    severity: "critical",
                    anomalyReason: usedReason
                );
                await _db.SaveChangesAsync();

                return new ScanCouponResultDto(false, "redeemed", usedReason, true, usedReason, coupon.Id, coupon.Code, coupon.Title, coupon.DiscountValue, coupon.DiscountType, ownerName, ownerPhone, coupon.ExpiresAtUtc, coupon.RedeemedAtUtc);
            }

            // 4. Anulado o vencido
            if (coupon.Status == CouponStatuses.Revoked || (coupon.ExpiresAtUtc.HasValue && coupon.ExpiresAtUtc.Value < DateTime.UtcNow))
            {
                var expired = coupon.Status != CouponStatuses.Revoked;
                if (expired && coupon.Status == CouponStatuses.Active)
                    coupon.Status = CouponStatuses.Expired;

                var reason = expired
                    ? $"Intento de usar el cupón vencido #{coupon.Code}."
                    : $"Intento de usar el cupón anulado #{coupon.Code}.";

                AddMovement(
                    businessId: businessId,
                    couponId: coupon.Id,
                    couponCode: coupon.Code,
                    customerId: coupon.CustomerAccountId,
                    customerName: ownerName,
                    movementType: CouponMovementTypes.ScanRejectedExpired,
                    discountValue: coupon.DiscountValue,
                    actorType: "admin",
                    actorUserId: actorUserId,
                    actorName: actorName,
                    details: reason,
                    ipAddress: ipAddress,
                    isSuspicious: true,
                    severity: "warning",
                    anomalyReason: reason
                );
                await _db.SaveChangesAsync();

                return new ScanCouponResultDto(false, expired ? "expired" : "revoked", reason, true, reason, coupon.Id, coupon.Code, coupon.Title, coupon.DiscountValue, coupon.DiscountType, ownerName, ownerPhone, coupon.ExpiresAtUtc, coupon.RedeemedAtUtc);
            }

            // 5. Si solo es vista previa (verificar antes de confirmar), devolver OK sin consumir aún
            if (!consume)
            {
                return new ScanCouponResultDto(
                    true,
                    "active",
                    $"Cupón válido de {ownerName}: {coupon.DiscountValue:0.##}% de descuento.",
                    false,
                    null,
                    coupon.Id,
                    coupon.Code,
                    coupon.Title,
                    coupon.DiscountValue,
                    coupon.DiscountType,
                    ownerName,
                    ownerPhone,
                    coupon.ExpiresAtUtc,
                    null
                );
            }

            // 6. CONSUMIR Y ELIMINAR DE LA BOLSA ACTIVA DEL CLIENTE
            var nowUtc = DateTime.UtcNow;
            var last24h = nowUtc.AddHours(-24);
            var customerRedeems24h = await _db.CustomerCoupons.CountAsync(c =>
                c.BusinessId == businessId &&
                c.CustomerAccountId == coupon.CustomerAccountId &&
                c.Status == CouponStatuses.Redeemed &&
                c.RedeemedAtUtc >= last24h);

            var rapidRedeemAnomaly = customerRedeems24h >= 2;
            var anomalyReason = rapidRedeemAnomaly
                ? $"Límite de uso superado: {ownerName} consumió {customerRedeems24h + 1} cupones en menos de 24 horas (máximo permitido: 2 cupones por servicio)."
                : null;

            coupon.Status = CouponStatuses.Redeemed;
            coupon.RedeemedAtUtc = nowUtc;
            coupon.RedeemedByUserId = actorUserId;

            AddMovement(
                businessId: businessId,
                couponId: coupon.Id,
                couponCode: coupon.Code,
                customerId: coupon.CustomerAccountId,
                customerName: ownerName,
                movementType: isCameraScan ? CouponMovementTypes.RedeemedQr : CouponMovementTypes.RedeemedManual,
                discountValue: coupon.DiscountValue,
                actorType: "admin",
                actorUserId: actorUserId,
                actorName: actorName,
                details: $"Cupón #{coupon.Code} ({coupon.DiscountValue:0.##}% OFF) consumido {(isCameraScan ? "por escaneo QR" : "por código manual")} y eliminado de la bolsa de {ownerName}.",
                ipAddress: ipAddress,
                isSuspicious: rapidRedeemAnomaly,
                severity: rapidRedeemAnomaly ? "warning" : "info",
                anomalyReason: anomalyReason
            );

            await _db.SaveChangesAsync();

            return new ScanCouponResultDto(
                true,
                "redeemed",
                $"¡Cupón #{coupon.Code} ({coupon.DiscountValue:0.##}% OFF) consumido y eliminado de la bolsa de {ownerName}!",
                rapidRedeemAnomaly,
                anomalyReason,
                coupon.Id,
                coupon.Code,
                coupon.Title,
                coupon.DiscountValue,
                coupon.DiscountType,
                ownerName,
                ownerPhone,
                coupon.ExpiresAtUtc,
                nowUtc
            );
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<(bool Ok, string? Error)> RevokeCouponAsync(
        Guid businessId,
        Guid couponId,
        string? reason,
        Guid? actorUserId,
        string actorName,
        string ipAddress)
    {
        var coupon = await _db.CustomerCoupons
            .Include(c => c.CustomerAccount)
            .FirstOrDefaultAsync(c => c.Id == couponId && c.BusinessId == businessId);
        if (coupon is null) return (false, "Cupón no encontrado.");
        if (coupon.Status != CouponStatuses.Active)
            return (false, "Solo se pueden anular cupones activos.");

        coupon.Status = CouponStatuses.Revoked;
        coupon.RevokedAtUtc = DateTime.UtcNow;

        var ownerName = coupon.CustomerAccount?.FullName ?? "Cliente";
        var note = string.IsNullOrWhiteSpace(reason) ? "Anulado manualmente desde el panel admin." : reason.Trim();

        AddMovement(
            businessId: businessId,
            couponId: coupon.Id,
            couponCode: coupon.Code,
            customerId: coupon.CustomerAccountId,
            customerName: ownerName,
            movementType: CouponMovementTypes.Revoked,
            discountValue: coupon.DiscountValue,
            actorType: "admin",
            actorUserId: actorUserId,
            actorName: actorName,
            details: $"Cupón #{coupon.Code} ({coupon.DiscountValue:0.##}%) anulado de la bolsa de {ownerName}. Motivo: {note}",
            ipAddress: ipAddress,
            isSuspicious: false,
            severity: "info",
            anomalyReason: null
        );

        await _db.SaveChangesAsync();
        return (true, null);
    }

    public async Task<List<CustomerCouponDto>> GetCustomerWalletAsync(Guid businessId, Guid customerAccountId)
    {
        var nowUtc = DateTime.UtcNow;
        var list = await _db.CustomerCoupons
            .Where(c => c.BusinessId == businessId && c.CustomerAccountId == customerAccountId)
            .OrderByDescending(c => c.CreatedAtUtc)
            .ToListAsync();

        var dirty = false;
        foreach (var c in list)
        {
            if (c.Status == CouponStatuses.Active && c.ExpiresAtUtc.HasValue && c.ExpiresAtUtc.Value < nowUtc)
            {
                c.Status = CouponStatuses.Expired;
                dirty = true;
            }
        }
        if (dirty) await _db.SaveChangesAsync();

        return list.Select(ToCouponDto).ToList();
    }

    public async Task<AdminCouponsOverviewDto> GetAdminOverviewAsync(Guid businessId)
    {
        var settings = await GetOrCreateSettingsAsync(businessId);
        var nowUtc = DateTime.UtcNow;

        var customers = await _db.CustomerAccounts
            .AsNoTracking()
            .Where(c => c.BusinessId == businessId)
            .OrderByDescending(c => c.CreatedAtUtc)
            .ToListAsync();

        var allCoupons = await _db.CustomerCoupons
            .Where(c => c.BusinessId == businessId)
            .OrderByDescending(c => c.CreatedAtUtc)
            .ToListAsync();

        var dirty = false;
        foreach (var c in allCoupons)
        {
            if (c.Status == CouponStatuses.Active && c.ExpiresAtUtc.HasValue && c.ExpiresAtUtc.Value < nowUtc)
            {
                c.Status = CouponStatuses.Expired;
                dirty = true;
            }
        }
        if (dirty) await _db.SaveChangesAsync();

        var couponsByCustomer = allCoupons.GroupBy(c => c.CustomerAccountId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var wallets = customers.Select(cust =>
        {
            var custCoupons = couponsByCustomer.TryGetValue(cust.Id, out var list) ? list : new List<CustomerCoupon>();
            return new AdminCustomerWalletDto(
                cust.Id,
                cust.FullName,
                cust.Email,
                cust.Phone,
                cust.ReferralCode,
                custCoupons.Count(c => c.Status == CouponStatuses.Active),
                custCoupons.Count(c => c.Status == CouponStatuses.Redeemed),
                custCoupons.Select(ToCouponDto).ToList()
            );
        })
        .OrderByDescending(w => w.ActiveCouponsCount)
        .ThenByDescending(w => w.Coupons.Count)
        .ToList();

        var recentMovements = await _db.CouponMovements
            .AsNoTracking()
            .Where(m => m.BusinessId == businessId)
            .OrderByDescending(m => m.CreatedAtUtc)
            .Take(120)
            .ToListAsync();

        var activeAlerts = await _db.CouponMovements
            .AsNoTracking()
            .Where(m => m.BusinessId == businessId && m.IsSuspicious && m.AcknowledgedAtUtc == null)
            .OrderByDescending(m => m.CreatedAtUtc)
            .Take(50)
            .ToListAsync();

        return new AdminCouponsOverviewDto(
            ToSettingsDto(settings),
            allCoupons.Count(c => c.Status == CouponStatuses.Active),
            allCoupons.Count(c => c.Status == CouponStatuses.Redeemed),
            activeAlerts.Count,
            wallets,
            recentMovements.Select(ToMovementDto).ToList(),
            activeAlerts.Select(ToMovementDto).ToList()
        );
    }

    public async Task<bool> AcknowledgeAlertAsync(Guid businessId, Guid movementId)
    {
        var mov = await _db.CouponMovements
            .FirstOrDefaultAsync(m => m.Id == movementId && m.BusinessId == businessId && m.IsSuspicious);
        if (mov is null) return false;
        mov.AcknowledgedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        return true;
    }

    public async Task<int> AcknowledgeAllAlertsAsync(Guid businessId)
    {
        var list = await _db.CouponMovements
            .Where(m => m.BusinessId == businessId && m.IsSuspicious && m.AcknowledgedAtUtc == null)
            .ToListAsync();
        var now = DateTime.UtcNow;
        foreach (var m in list) m.AcknowledgedAtUtc = now;
        await _db.SaveChangesAsync();
        return list.Count;
    }

    // ---------------- Helpers internos ----------------
    private async Task<CustomerCoupon> CreateCouponEntityAsync(
        Business business,
        Guid customerAccountId,
        string title,
        string description,
        decimal discountValue,
        string sourceType,
        Guid? relatedCustomerAccountId,
        Guid? relatedBookingId,
        DateTime? expiresAtUtc)
    {
        var couponId = Guid.NewGuid();
        var code = await GenerateUniqueCouponCodeAsync(business);
        var qrToken = BuildSignedQrToken(business.Id, couponId, customerAccountId);

        return new CustomerCoupon
        {
            Id = couponId,
            BusinessId = business.Id,
            CustomerAccountId = customerAccountId,
            Code = code,
            QrToken = qrToken,
            Title = title.Length > 140 ? title[..140] : title,
            Description = description.Length > 300 ? description[..300] : description,
            DiscountType = CouponDiscountTypes.Percent,
            DiscountValue = discountValue,
            SourceType = sourceType,
            RelatedCustomerAccountId = relatedCustomerAccountId,
            RelatedBookingId = relatedBookingId,
            Status = CouponStatuses.Active,
            ExpiresAtUtc = expiresAtUtc,
            CreatedAtUtc = DateTime.UtcNow,
        };
    }

    private async Task<string> GenerateUniqueCouponCodeAsync(Business business)
    {
        var prefix = new string(business.Slug.Where(char.IsLetterOrDigit).Take(4).ToArray()).ToUpperInvariant();
        if (string.IsNullOrEmpty(prefix)) prefix = "CPN";

        for (var attempt = 0; attempt < 25; attempt++)
        {
            var partA = RandomString(4);
            var partB = RandomString(4);
            var code = $"CPN-{prefix}-{partA}{partB}";
            if (!await _db.CustomerCoupons.AnyAsync(c => c.BusinessId == business.Id && c.Code == code))
                return code;
        }
        return $"CPN-{prefix}-{Guid.NewGuid().ToString("N")[..8].ToUpperInvariant()}";
    }

    private string BuildSignedQrToken(Guid businessId, Guid couponId, Guid customerAccountId)
    {
        var nonce = Convert.ToHexString(RandomNumberGenerator.GetBytes(10)).ToLowerInvariant();
        var sig = ComputeHmacHex($"{businessId:N}:{couponId:N}:{customerAccountId:N}:{nonce}");
        return $"CPN1.{nonce}.{sig}";
    }

    private bool VerifyQrTokenSignature(CustomerCoupon coupon)
    {
        if (string.IsNullOrWhiteSpace(coupon.QrToken)) return false;
        var parts = coupon.QrToken.Split('.');
        if (parts.Length != 3 || parts[0] != "CPN1") return false;
        var expected = ComputeHmacHex($"{coupon.BusinessId:N}:{coupon.Id:N}:{coupon.CustomerAccountId:N}:{parts[1]}");
        return CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(expected),
            Encoding.ASCII.GetBytes(parts[2]));
    }

    private string ComputeHmacHex(string data)
    {
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(_hmacSecret));
        var hash = hmac.ComputeHash(Encoding.UTF8.GetBytes(data));
        return Convert.ToHexString(hash)[..24].ToLowerInvariant();
    }

    private void AddMovement(
        Guid businessId,
        Guid? couponId,
        string couponCode,
        Guid? customerId,
        string customerName,
        string movementType,
        decimal? discountValue,
        string actorType,
        Guid? actorUserId,
        string actorName,
        string details,
        string ipAddress,
        bool isSuspicious,
        string severity,
        string? anomalyReason)
    {
        _db.CouponMovements.Add(new CouponMovement
        {
            BusinessId = businessId,
            CouponId = couponId,
            CouponCode = (couponCode ?? string.Empty).Length > 32 ? couponCode![..32] : (couponCode ?? string.Empty),
            CustomerAccountId = customerId,
            CustomerNameSnapshot = (customerName ?? string.Empty).Length > 120 ? customerName![..120] : (customerName ?? string.Empty),
            MovementType = movementType,
            DiscountValue = discountValue,
            ActorType = actorType,
            ActorUserId = actorUserId,
            ActorName = (actorName ?? string.Empty).Length > 120 ? actorName![..120] : (actorName ?? string.Empty),
            Details = (details ?? string.Empty).Length > 500 ? details![..500] : (details ?? string.Empty),
            IpAddress = (ipAddress ?? string.Empty).Length > 64 ? ipAddress![..64] : (ipAddress ?? string.Empty),
            IsSuspicious = isSuspicious,
            Severity = severity,
            AnomalyReason = anomalyReason is not null && anomalyReason.Length > 300 ? anomalyReason[..300] : anomalyReason,
            CreatedAtUtc = DateTime.UtcNow,
        });
    }

    private static string RandomString(int length)
    {
        var bytes = RandomNumberGenerator.GetBytes(length);
        var chars = new char[length];
        for (var i = 0; i < length; i++)
            chars[i] = CodeAlphabet[bytes[i] % CodeAlphabet.Length];
        return new string(chars);
    }

    public static string NormalizePhoneDigits(string? raw)
    {
        var digits = new string((raw ?? string.Empty).Where(char.IsDigit).ToArray());
        // Normalizar prefijos de país tomando últimos 8 dígitos si es móvil estándar (evita burlar con +53 vs local)
        return digits.Length > 8 ? digits[^8..] : digits;
    }

    public static CouponSettingsDto ToSettingsDto(CouponSettings s) =>
        new(s.ReferralCouponsEnabled, s.ReferrerDiscountPercent, s.ReferredDiscountPercent, s.DefaultValidityDays, s.UpdatedAtUtc);

    public static CustomerCouponDto ToCouponDto(CustomerCoupon c) =>
        new(c.Id, c.Code, c.QrToken, c.Title, c.Description, c.DiscountType, c.DiscountValue, c.SourceType, c.Status, c.ExpiresAtUtc, c.CreatedAtUtc, c.RedeemedAtUtc, c.RevokedAtUtc);

    public static CouponMovementDto ToMovementDto(CouponMovement m) =>
        new(m.Id, m.CouponId, m.CouponCode, m.CustomerAccountId, m.CustomerNameSnapshot, m.MovementType, m.DiscountValue, m.ActorType, m.ActorName, m.Details, m.IpAddress, m.IsSuspicious, m.Severity, m.AnomalyReason, m.AcknowledgedAtUtc, m.CreatedAtUtc);
}
