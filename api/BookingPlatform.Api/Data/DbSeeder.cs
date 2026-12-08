using System.Text.Json;
using BookingPlatform.Api.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Data;

public static class DbSeeder
{
    public static async Task SeedAsync(AppDbContext db, IConfiguration config)
    {
        await db.Database.EnsureCreatedAsync();
        await EnsureSqliteCampaignSchemaAsync(db);
        await EnsurePushSchemaAsync(db);
        await EnsureCouponSchemaAsync(db);
        await EnsureLoyaltySchemaAsync(db);

        var hasher = new PasswordHasher<User>();

        // 1. Crear SuperAdmin de la plataforma si no existe
        var superEmail = (config["Seed:SuperAdminEmail"] ?? "superadmin@plataforma.local").Trim().ToLowerInvariant();
        var superPass = config["Seed:SuperAdminPassword"] ?? "SuperAdmin123!";

        if (!await db.Users.AnyAsync(u => u.Role == Roles.SuperAdmin))
        {
            var superAdmin = new User
            {
                Email = superEmail,
                FullName = "Administrador de Plataforma",
                Role = Roles.SuperAdmin,
                IsActive = true,
            };
            superAdmin.PasswordHash = hasher.HashPassword(superAdmin, superPass);
            db.Users.Add(superAdmin);
        }

        // 2. Crear negocio inicial 3N1K Barber si no existe
        if (!await db.Businesses.AnyAsync(b => b.Slug == "3n1k-barber"))
        {
            var business = new Business
            {
                Slug = "3n1k-barber",
                Name = "3N1K Barber",
                BusinessType = "barbershop",
                Tagline = "Precisión en cada trazo, estilo sin exceso.",
                Address = "Rodríguez #73, Apartamento 5",
                AddressDetails = "Entre Rabí y San Indalecio, Santo Suárez, 10 de Octubre",
                Phone = "+53 58883314",
                WhatsappNumber = "5358883314",
                Currency = "CUP",
                TimeZone = "America/Havana",
                StaffLabelSingular = "Barbero",
                StaffLabelPlural = "Barberos",
                WorkDaysCsv = "1,2,3,4,5,6",
                OpenTime = new TimeOnly(9, 0),
                CloseTime = new TimeOnly(20, 0),
                BreakEnabled = true,
                BreakStart = new TimeOnly(12, 30),
                BreakEnd = new TimeOnly(13, 30),
                SlotIntervalMinutes = 45,
                MaxDaysAhead = 30,
                MinNoticeMinutes = 30,
                AllowedOriginsCsv = "*",
                IsActive = true,
            };

            db.Businesses.Add(business);

            // Usuario dueño de 3N1K Barber
            var ownerEmail = (config["Seed:DefaultOwnerEmail"] ?? "admin@3n1kbarber.local").Trim().ToLowerInvariant();
            var ownerPass = config["Seed:DefaultOwnerPassword"] ?? "3N1K2026!";

            var owner = new User
            {
                BusinessId = business.Id,
                Email = ownerEmail,
                FullName = "Dueño 3N1K Barber",
                Role = Roles.Owner,
                IsActive = true,
            };
            owner.PasswordHash = hasher.HashPassword(owner, ownerPass);
            db.Users.Add(owner);

            // Barbero principal (si luego agrega más barberos en admin.html, aparece el selector automáticamente)
            db.StaffMembers.Add(new StaffMember
            {
                BusinessId = business.Id,
                Name = "Barbero Principal",
                Specialty = "Degradados, corte clásico y perfilado de barba",
                Bio = "Atención personalizada con cita previa.",
                IsActive = true,
                SortOrder = 1,
                UseBusinessSchedule = true,
            });

            // Los 4 servicios oficiales de 3N1K Barber
            db.Services.AddRange(
                new ServiceItem
                {
                    BusinessId = business.Id,
                    Name = "Corte Tradicional",
                    BadgeText = "01 · CLÁSICO",
                    Description = "Corte simple sin degradados. Limpio, equilibrado y atemporal, ideal para un acabado sobrio y prolijo.",
                    FeaturesJson = JsonSerializer.Serialize(new[]
                    {
                        "Corte clásico a tijera y/o máquina",
                        "Sin degradados (fade)",
                        "Limpieza de contornos y cuello",
                    }),
                    Price = 600,
                    DurationMinutes = 30,
                    IsFeatured = false,
                    IsExtra = false,
                    AllowExtraAddons = true,
                    SortOrder = 1,
                    IsActive = true,
                },
                new ServiceItem
                {
                    BusinessId = business.Id,
                    Name = "Corte de Estilo",
                    BadgeText = "02 · POPULAR",
                    Description = "Cortes populares con degradados precisos y modernos. Incluye perfilado limpio de cejas.",
                    FeaturesJson = JsonSerializer.Serialize(new[]
                    {
                        "Degradados modernos (fade, taper, crop)",
                        "Incluye diseño y perfilado de cejas",
                        "Acabado nítido y definido",
                    }),
                    Price = 800,
                    DurationMinutes = 45,
                    IsFeatured = true,
                    IsExtra = false,
                    AllowExtraAddons = false,
                    SortOrder = 2,
                    IsActive = true,
                },
                new ServiceItem
                {
                    BusinessId = business.Id,
                    Name = "Corte Premium",
                    BadgeText = "03 · COMPLETO",
                    Description = "Nuestra experiencia integral: corte con estilo y degradado a medida más diseño completo de barba.",
                    FeaturesJson = JsonSerializer.Serialize(new[]
                    {
                        "Corte con estilo y degradado de precisión",
                        "Arreglo, rebaje y delineado de barba",
                        "Perfilado de cejas incluido",
                    }),
                    Price = 1000,
                    DurationMinutes = 60,
                    IsFeatured = false,
                    IsExtra = false,
                    AllowExtraAddons = false,
                    SortOrder = 3,
                    IsActive = true,
                },
                new ServiceItem
                {
                    BusinessId = business.Id,
                    Name = "Barba y Cejas",
                    BadgeText = "SERVICIO EXTRA",
                    Description = "Perfilado de barba con líneas limpias y arreglo de cejas. Ideal como mantenimiento rápido entre cortes o complemento.",
                    FeaturesJson = JsonSerializer.Serialize(new[]
                    {
                        "Delineado y rebaje de barba",
                        "Perfilado limpio de cejas",
                    }),
                    Price = 500,
                    DurationMinutes = 25,
                    IsFeatured = false,
                    IsExtra = true,
                    AllowExtraAddons = false,
                    SortOrder = 4,
                    IsActive = true,
                }
            );

            // Campañas iniciales de ejemplo para 3N1K Barber (editables o eliminables en admin.html)
            var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-5));
            db.Campaigns.AddRange(
                new Campaign
                {
                    BusinessId = business.Id,
                    Title = "Top 3 Clientes del Mes",
                    Description = "Los 3 clientes con más citas completadas este mes ganan recompensas exclusivas en el estudio.",
                    Mode = CampaignModes.Ranking,
                    MetricType = CampaignMetrics.Visits,
                    TopCount = 3,
                    RewardTitle = "Corte Premium Gratis",
                    RewardDetails = "1º Corte Premium · 2º Corte de Estilo · 3º Barba y Cejas",
                    StartDate = today,
                    EndDate = today.AddDays(30),
                    AutoEnroll = true,
                    IsActive = true,
                },
                new Campaign
                {
                    BusinessId = business.Id,
                    Title = "Reto Trae un Acompañante",
                    Description = "Comparte tu código o ven con un amigo. Al completar su cita, desbloqueas tu recompensa.",
                    Mode = CampaignModes.Mission,
                    MetricType = CampaignMetrics.Referrals,
                    TargetValue = 1,
                    TopCount = 3,
                    RewardTitle = "Barba y Cejas Gratis",
                    RewardDetails = "Válido en tu próxima visita al estudio",
                    StartDate = today,
                    EndDate = today.AddDays(45),
                    AutoEnroll = false,
                    IsActive = true,
                }
            );
        }

        await db.SaveChangesAsync();

        // Garantizar campaña destacada permanente "Tarjeta de Puntos · 10 Cortes" en todos los negocios
        await EnsureFeaturedLoyaltyCampaignsAsync(db);
    }

    /// <summary>
    /// Actualización segura de esquema para bases SQLite locales creadas antes de agregar
    /// cuentas de clientes y campañas, preservando datos existentes.
    /// </summary>
    private static async Task EnsureSqliteCampaignSchemaAsync(AppDbContext db)
    {
        if (!db.Database.IsSqlite()) return;

        var conn = db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync();

        // 1. Tablas nuevas (idempotentes)
        await db.Database.ExecuteSqlRawAsync("""
            CREATE TABLE IF NOT EXISTS "CustomerAccounts" (
                "Id" TEXT NOT NULL CONSTRAINT "PK_CustomerAccounts" PRIMARY KEY,
                "BusinessId" TEXT NOT NULL,
                "FullName" TEXT NOT NULL,
                "Email" TEXT NOT NULL,
                "Phone" TEXT NOT NULL,
                "PasswordHash" TEXT NOT NULL,
                "ReferralCode" TEXT NOT NULL,
                "IsActive" INTEGER NOT NULL,
                "CreatedAtUtc" TEXT NOT NULL,
                CONSTRAINT "FK_CustomerAccounts_Businesses_BusinessId" FOREIGN KEY ("BusinessId") REFERENCES "Businesses" ("Id") ON DELETE CASCADE
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_CustomerAccounts_BusinessId_Email" ON "CustomerAccounts" ("BusinessId", "Email");
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_CustomerAccounts_BusinessId_ReferralCode" ON "CustomerAccounts" ("BusinessId", "ReferralCode");

            CREATE TABLE IF NOT EXISTS "Campaigns" (
                "Id" TEXT NOT NULL CONSTRAINT "PK_Campaigns" PRIMARY KEY,
                "BusinessId" TEXT NOT NULL,
                "Title" TEXT NOT NULL,
                "Description" TEXT NOT NULL,
                "Mode" TEXT NOT NULL,
                "MetricType" TEXT NOT NULL,
                "TargetValue" TEXT NULL,
                "TopCount" INTEGER NOT NULL,
                "RewardTitle" TEXT NOT NULL,
                "RewardDetails" TEXT NOT NULL,
                "StartDate" TEXT NOT NULL,
                "EndDate" TEXT NOT NULL,
                "AutoEnroll" INTEGER NOT NULL,
                "IsActive" INTEGER NOT NULL,
                "CreatedAtUtc" TEXT NOT NULL,
                CONSTRAINT "FK_Campaigns_Businesses_BusinessId" FOREIGN KEY ("BusinessId") REFERENCES "Businesses" ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_Campaigns_BusinessId_StartDate_EndDate" ON "Campaigns" ("BusinessId", "StartDate", "EndDate");

            CREATE TABLE IF NOT EXISTS "CampaignEnrollments" (
                "Id" TEXT NOT NULL CONSTRAINT "PK_CampaignEnrollments" PRIMARY KEY,
                "BusinessId" TEXT NOT NULL,
                "CampaignId" TEXT NOT NULL,
                "CustomerAccountId" TEXT NOT NULL,
                "EnrolledAtUtc" TEXT NOT NULL,
                "RewardClaimed" INTEGER NOT NULL,
                "RewardClaimedAtUtc" TEXT NULL,
                CONSTRAINT "FK_CampaignEnrollments_Campaigns_CampaignId" FOREIGN KEY ("CampaignId") REFERENCES "Campaigns" ("Id") ON DELETE CASCADE,
                CONSTRAINT "FK_CampaignEnrollments_CustomerAccounts_CustomerAccountId" FOREIGN KEY ("CustomerAccountId") REFERENCES "CustomerAccounts" ("Id") ON DELETE CASCADE
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_CampaignEnrollments_CampaignId_CustomerAccountId" ON "CampaignEnrollments" ("CampaignId", "CustomerAccountId");

            CREATE TABLE IF NOT EXISTS "CampaignBonusEvents" (
                "Id" TEXT NOT NULL CONSTRAINT "PK_CampaignBonusEvents" PRIMARY KEY,
                "BusinessId" TEXT NOT NULL,
                "CampaignId" TEXT NULL,
                "CustomerAccountId" TEXT NOT NULL,
                "MetricType" TEXT NOT NULL,
                "Amount" TEXT NOT NULL,
                "Note" TEXT NOT NULL,
                "CreatedAtUtc" TEXT NOT NULL,
                CONSTRAINT "FK_CampaignBonusEvents_Campaigns_CampaignId" FOREIGN KEY ("CampaignId") REFERENCES "Campaigns" ("Id") ON DELETE CASCADE,
                CONSTRAINT "FK_CampaignBonusEvents_CustomerAccounts_CustomerAccountId" FOREIGN KEY ("CustomerAccountId") REFERENCES "CustomerAccounts" ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_CampaignBonusEvents_BusinessId_CampaignId" ON "CampaignBonusEvents" ("BusinessId", "CampaignId");
        """);

        // 2. Columnas nuevas en Bookings si la tabla provenía de una versión anterior
        var existingCols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = "PRAGMA table_info(\"Bookings\");";
            using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                existingCols.Add(reader.GetString(1));
            }
        }

        if (!existingCols.Contains("CustomerAccountId"))
        {
            await db.Database.ExecuteSqlRawAsync("ALTER TABLE \"Bookings\" ADD COLUMN \"CustomerAccountId\" TEXT NULL;");
            await db.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_Bookings_CustomerAccountId\" ON \"Bookings\" (\"CustomerAccountId\");");
        }
        if (!existingCols.Contains("ReferredByCustomerId"))
        {
            await db.Database.ExecuteSqlRawAsync("ALTER TABLE \"Bookings\" ADD COLUMN \"ReferredByCustomerId\" TEXT NULL;");
            await db.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_Bookings_ReferredByCustomerId\" ON \"Bookings\" (\"ReferredByCustomerId\");");
        }
    }

    private static async Task EnsurePushSchemaAsync(AppDbContext db)
    {
        if (db.Database.IsSqlServer())
        {
            await db.Database.ExecuteSqlRawAsync("""
                IF OBJECT_ID(N'dbo.PushVapidConfigs', N'U') IS NULL
                BEGIN
                    CREATE TABLE [dbo].[PushVapidConfigs] (
                        [Id] INT NOT NULL CONSTRAINT [PK_PushVapidConfigs] PRIMARY KEY,
                        [PublicKey] NVARCHAR(200) NOT NULL,
                        [PrivateKey] NVARCHAR(200) NOT NULL,
                        [Subject] NVARCHAR(200) NOT NULL,
                        [CreatedAtUtc] DATETIME2 NOT NULL
                    );
                END;

                IF OBJECT_ID(N'dbo.BookingPushSubscriptions', N'U') IS NULL
                BEGIN
                    CREATE TABLE [dbo].[BookingPushSubscriptions] (
                        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_BookingPushSubscriptions] PRIMARY KEY,
                        [BusinessId] UNIQUEIDENTIFIER NOT NULL,
                        [BookingId] UNIQUEIDENTIFIER NOT NULL,
                        [BookingCode] NVARCHAR(24) NOT NULL,
                        [Endpoint] NVARCHAR(1000) NOT NULL,
                        [P256dh] NVARCHAR(200) NOT NULL,
                        [Auth] NVARCHAR(200) NOT NULL,
                        [IsActive] BIT NOT NULL,
                        [Reminder24hSentAtUtc] DATETIME2 NULL,
                        [Reminder2hSentAtUtc] DATETIME2 NULL,
                        [Reminder30mSentAtUtc] DATETIME2 NULL,
                        [CreatedAtUtc] DATETIME2 NOT NULL,
                        CONSTRAINT [FK_BookingPushSubscriptions_Businesses_BusinessId] FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses] ([Id]) ON DELETE CASCADE,
                        CONSTRAINT [FK_BookingPushSubscriptions_Bookings_BookingId] FOREIGN KEY ([BookingId]) REFERENCES [dbo].[Bookings] ([Id]) ON DELETE NO ACTION
                    );
                    CREATE INDEX [IX_BookingPushSubscriptions_BusinessId_BookingId] ON [dbo].[BookingPushSubscriptions] ([BusinessId], [BookingId]);
                    CREATE INDEX [IX_BookingPushSubscriptions_IsActive] ON [dbo].[BookingPushSubscriptions] ([IsActive]);
                END;
            """);
            return;
        }

        if (db.Database.IsSqlite())
        {
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS "PushVapidConfigs" (
                    "Id" INTEGER NOT NULL CONSTRAINT "PK_PushVapidConfigs" PRIMARY KEY,
                    "PublicKey" TEXT NOT NULL,
                    "PrivateKey" TEXT NOT NULL,
                    "Subject" TEXT NOT NULL,
                    "CreatedAtUtc" TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS "BookingPushSubscriptions" (
                    "Id" TEXT NOT NULL CONSTRAINT "PK_BookingPushSubscriptions" PRIMARY KEY,
                    "BusinessId" TEXT NOT NULL,
                    "BookingId" TEXT NOT NULL,
                    "BookingCode" TEXT NOT NULL,
                    "Endpoint" TEXT NOT NULL,
                    "P256dh" TEXT NOT NULL,
                    "Auth" TEXT NOT NULL,
                    "IsActive" INTEGER NOT NULL,
                    "Reminder24hSentAtUtc" TEXT NULL,
                    "Reminder2hSentAtUtc" TEXT NULL,
                    "Reminder30mSentAtUtc" TEXT NULL,
                    "CreatedAtUtc" TEXT NOT NULL,
                    CONSTRAINT "FK_BookingPushSubscriptions_Businesses_BusinessId" FOREIGN KEY ("BusinessId") REFERENCES "Businesses" ("Id") ON DELETE CASCADE,
                    CONSTRAINT "FK_BookingPushSubscriptions_Bookings_BookingId" FOREIGN KEY ("BookingId") REFERENCES "Bookings" ("Id") ON DELETE NO ACTION
                );
                CREATE INDEX IF NOT EXISTS "IX_BookingPushSubscriptions_BusinessId_BookingId" ON "BookingPushSubscriptions" ("BusinessId", "BookingId");
                CREATE INDEX IF NOT EXISTS "IX_BookingPushSubscriptions_IsActive" ON "BookingPushSubscriptions" ("IsActive");
            """);
            return;
        }

        if (db.Database.IsNpgsql())
        {
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS "PushVapidConfigs" (
                    "Id" INTEGER NOT NULL PRIMARY KEY,
                    "PublicKey" VARCHAR(200) NOT NULL,
                    "PrivateKey" VARCHAR(200) NOT NULL,
                    "Subject" VARCHAR(200) NOT NULL,
                    "CreatedAtUtc" TIMESTAMPTZ NOT NULL
                );

                CREATE TABLE IF NOT EXISTS "BookingPushSubscriptions" (
                    "Id" UUID NOT NULL PRIMARY KEY,
                    "BusinessId" UUID NOT NULL REFERENCES "Businesses" ("Id") ON DELETE CASCADE,
                    "BookingId" UUID NOT NULL REFERENCES "Bookings" ("Id") ON DELETE NO ACTION,
                    "BookingCode" VARCHAR(24) NOT NULL,
                    "Endpoint" VARCHAR(1000) NOT NULL,
                    "P256dh" VARCHAR(200) NOT NULL,
                    "Auth" VARCHAR(200) NOT NULL,
                    "IsActive" BOOLEAN NOT NULL,
                    "Reminder24hSentAtUtc" TIMESTAMPTZ NULL,
                    "Reminder2hSentAtUtc" TIMESTAMPTZ NULL,
                    "Reminder30mSentAtUtc" TIMESTAMPTZ NULL,
                    "CreatedAtUtc" TIMESTAMPTZ NOT NULL
                );
                CREATE INDEX IF NOT EXISTS "IX_BookingPushSubscriptions_BusinessId_BookingId" ON "BookingPushSubscriptions" ("BusinessId", "BookingId");
                CREATE INDEX IF NOT EXISTS "IX_BookingPushSubscriptions_IsActive" ON "BookingPushSubscriptions" ("IsActive");
            """);
        }
    }

    private static async Task EnsureCouponSchemaAsync(AppDbContext db)
    {
        if (db.Database.IsSqlServer())
        {
            await db.Database.ExecuteSqlRawAsync("""
                IF OBJECT_ID(N'dbo.CouponSettings', N'U') IS NULL
                BEGIN
                    CREATE TABLE [dbo].[CouponSettings] (
                        [BusinessId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_CouponSettings] PRIMARY KEY,
                        [ReferralCouponsEnabled] BIT NOT NULL,
                        [ReferrerDiscountPercent] INT NOT NULL,
                        [ReferredDiscountPercent] INT NOT NULL,
                        [DefaultValidityDays] INT NOT NULL,
                        [UpdatedAtUtc] DATETIME2 NOT NULL,
                        CONSTRAINT [FK_CouponSettings_Businesses_BusinessId] FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses] ([Id]) ON DELETE CASCADE
                    );
                END;

                IF OBJECT_ID(N'dbo.CustomerCoupons', N'U') IS NULL
                BEGIN
                    CREATE TABLE [dbo].[CustomerCoupons] (
                        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_CustomerCoupons] PRIMARY KEY,
                        [BusinessId] UNIQUEIDENTIFIER NOT NULL,
                        [CustomerAccountId] UNIQUEIDENTIFIER NOT NULL,
                        [Code] NVARCHAR(32) NOT NULL,
                        [QrToken] NVARCHAR(128) NOT NULL,
                        [Title] NVARCHAR(140) NOT NULL,
                        [Description] NVARCHAR(300) NOT NULL,
                        [DiscountType] NVARCHAR(20) NOT NULL,
                        [DiscountValue] DECIMAL(10, 2) NOT NULL,
                        [SourceType] NVARCHAR(30) NOT NULL,
                        [RelatedCustomerAccountId] UNIQUEIDENTIFIER NULL,
                        [RelatedBookingId] UNIQUEIDENTIFIER NULL,
                        [Status] NVARCHAR(20) NOT NULL,
                        [ExpiresAtUtc] DATETIME2 NULL,
                        [CreatedAtUtc] DATETIME2 NOT NULL,
                        [RedeemedAtUtc] DATETIME2 NULL,
                        [RedeemedByUserId] UNIQUEIDENTIFIER NULL,
                        [RevokedAtUtc] DATETIME2 NULL,
                        CONSTRAINT [FK_CustomerCoupons_Businesses_BusinessId] FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses] ([Id]) ON DELETE CASCADE,
                        CONSTRAINT [FK_CustomerCoupons_CustomerAccounts_CustomerAccountId] FOREIGN KEY ([CustomerAccountId]) REFERENCES [dbo].[CustomerAccounts] ([Id]) ON DELETE NO ACTION
                    );
                    CREATE UNIQUE INDEX [IX_CustomerCoupons_BusinessId_Code] ON [dbo].[CustomerCoupons] ([BusinessId], [Code]);
                    CREATE UNIQUE INDEX [IX_CustomerCoupons_QrToken] ON [dbo].[CustomerCoupons] ([QrToken]);
                    CREATE INDEX [IX_CustomerCoupons_BusinessId_CustomerAccountId_Status] ON [dbo].[CustomerCoupons] ([BusinessId], [CustomerAccountId], [Status]);
                END;

                IF OBJECT_ID(N'dbo.CouponReferralGrants', N'U') IS NULL
                BEGIN
                    CREATE TABLE [dbo].[CouponReferralGrants] (
                        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_CouponReferralGrants] PRIMARY KEY,
                        [BusinessId] UNIQUEIDENTIFIER NOT NULL,
                        [ReferrerCustomerId] UNIQUEIDENTIFIER NOT NULL,
                        [ReferredCustomerId] UNIQUEIDENTIFIER NULL,
                        [ReferredPhoneDigits] NVARCHAR(30) NOT NULL,
                        [ReferrerCouponId] UNIQUEIDENTIFIER NULL,
                        [ReferredCouponId] UNIQUEIDENTIFIER NULL,
                        [Source] NVARCHAR(30) NOT NULL,
                        [CreatedAtUtc] DATETIME2 NOT NULL,
                        CONSTRAINT [FK_CouponReferralGrants_Businesses_BusinessId] FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses] ([Id]) ON DELETE CASCADE
                    );
                    CREATE INDEX [IX_CouponReferralGrants_BusinessId_ReferredCustomerId] ON [dbo].[CouponReferralGrants] ([BusinessId], [ReferredCustomerId]);
                    CREATE INDEX [IX_CouponReferralGrants_BusinessId_ReferredPhoneDigits] ON [dbo].[CouponReferralGrants] ([BusinessId], [ReferredPhoneDigits]);
                END;

                IF OBJECT_ID(N'dbo.CouponMovements', N'U') IS NULL
                BEGIN
                    CREATE TABLE [dbo].[CouponMovements] (
                        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_CouponMovements] PRIMARY KEY,
                        [BusinessId] UNIQUEIDENTIFIER NOT NULL,
                        [CouponId] UNIQUEIDENTIFIER NULL,
                        [CouponCode] NVARCHAR(32) NOT NULL,
                        [CustomerAccountId] UNIQUEIDENTIFIER NULL,
                        [CustomerNameSnapshot] NVARCHAR(120) NOT NULL,
                        [MovementType] NVARCHAR(40) NOT NULL,
                        [DiscountValue] DECIMAL(10, 2) NULL,
                        [ActorType] NVARCHAR(20) NOT NULL,
                        [ActorUserId] UNIQUEIDENTIFIER NULL,
                        [ActorName] NVARCHAR(120) NOT NULL,
                        [Details] NVARCHAR(500) NOT NULL,
                        [IpAddress] NVARCHAR(64) NOT NULL,
                        [IsSuspicious] BIT NOT NULL,
                        [Severity] NVARCHAR(20) NOT NULL,
                        [AnomalyReason] NVARCHAR(300) NULL,
                        [AcknowledgedAtUtc] DATETIME2 NULL,
                        [CreatedAtUtc] DATETIME2 NOT NULL,
                        CONSTRAINT [FK_CouponMovements_Businesses_BusinessId] FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses] ([Id]) ON DELETE CASCADE
                    );
                    CREATE INDEX [IX_CouponMovements_BusinessId_CreatedAtUtc] ON [dbo].[CouponMovements] ([BusinessId], [CreatedAtUtc]);
                    CREATE INDEX [IX_CouponMovements_BusinessId_IsSuspicious_AcknowledgedAtUtc] ON [dbo].[CouponMovements] ([BusinessId], [IsSuspicious], [AcknowledgedAtUtc]);
                END;
            """);
            return;
        }

        if (db.Database.IsSqlite())
        {
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS "CouponSettings" (
                    "BusinessId" TEXT NOT NULL CONSTRAINT "PK_CouponSettings" PRIMARY KEY,
                    "ReferralCouponsEnabled" INTEGER NOT NULL,
                    "ReferrerDiscountPercent" INTEGER NOT NULL,
                    "ReferredDiscountPercent" INTEGER NOT NULL,
                    "DefaultValidityDays" INTEGER NOT NULL,
                    "UpdatedAtUtc" TEXT NOT NULL,
                    CONSTRAINT "FK_CouponSettings_Businesses_BusinessId" FOREIGN KEY ("BusinessId") REFERENCES "Businesses" ("Id") ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS "CustomerCoupons" (
                    "Id" TEXT NOT NULL CONSTRAINT "PK_CustomerCoupons" PRIMARY KEY,
                    "BusinessId" TEXT NOT NULL,
                    "CustomerAccountId" TEXT NOT NULL,
                    "Code" TEXT NOT NULL,
                    "QrToken" TEXT NOT NULL,
                    "Title" TEXT NOT NULL,
                    "Description" TEXT NOT NULL,
                    "DiscountType" TEXT NOT NULL,
                    "DiscountValue" TEXT NOT NULL,
                    "SourceType" TEXT NOT NULL,
                    "RelatedCustomerAccountId" TEXT NULL,
                    "RelatedBookingId" TEXT NULL,
                    "Status" TEXT NOT NULL,
                    "ExpiresAtUtc" TEXT NULL,
                    "CreatedAtUtc" TEXT NOT NULL,
                    "RedeemedAtUtc" TEXT NULL,
                    "RedeemedByUserId" TEXT NULL,
                    "RevokedAtUtc" TEXT NULL,
                    CONSTRAINT "FK_CustomerCoupons_Businesses_BusinessId" FOREIGN KEY ("BusinessId") REFERENCES "Businesses" ("Id") ON DELETE CASCADE,
                    CONSTRAINT "FK_CustomerCoupons_CustomerAccounts_CustomerAccountId" FOREIGN KEY ("CustomerAccountId") REFERENCES "CustomerAccounts" ("Id") ON DELETE NO ACTION
                );
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_CustomerCoupons_BusinessId_Code" ON "CustomerCoupons" ("BusinessId", "Code");
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_CustomerCoupons_QrToken" ON "CustomerCoupons" ("QrToken");
                CREATE INDEX IF NOT EXISTS "IX_CustomerCoupons_BusinessId_CustomerAccountId_Status" ON "CustomerCoupons" ("BusinessId", "CustomerAccountId", "Status");

                CREATE TABLE IF NOT EXISTS "CouponReferralGrants" (
                    "Id" TEXT NOT NULL CONSTRAINT "PK_CouponReferralGrants" PRIMARY KEY,
                    "BusinessId" TEXT NOT NULL,
                    "ReferrerCustomerId" TEXT NOT NULL,
                    "ReferredCustomerId" TEXT NULL,
                    "ReferredPhoneDigits" TEXT NOT NULL,
                    "ReferrerCouponId" TEXT NULL,
                    "ReferredCouponId" TEXT NULL,
                    "Source" TEXT NOT NULL,
                    "CreatedAtUtc" TEXT NOT NULL,
                    CONSTRAINT "FK_CouponReferralGrants_Businesses_BusinessId" FOREIGN KEY ("BusinessId") REFERENCES "Businesses" ("Id") ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS "IX_CouponReferralGrants_BusinessId_ReferredCustomerId" ON "CouponReferralGrants" ("BusinessId", "ReferredCustomerId");
                CREATE INDEX IF NOT EXISTS "IX_CouponReferralGrants_BusinessId_ReferredPhoneDigits" ON "CouponReferralGrants" ("BusinessId", "ReferredPhoneDigits");

                CREATE TABLE IF NOT EXISTS "CouponMovements" (
                    "Id" TEXT NOT NULL CONSTRAINT "PK_CouponMovements" PRIMARY KEY,
                    "BusinessId" TEXT NOT NULL,
                    "CouponId" TEXT NULL,
                    "CouponCode" TEXT NOT NULL,
                    "CustomerAccountId" TEXT NULL,
                    "CustomerNameSnapshot" TEXT NOT NULL,
                    "MovementType" TEXT NOT NULL,
                    "DiscountValue" TEXT NULL,
                    "ActorType" TEXT NOT NULL,
                    "ActorUserId" TEXT NULL,
                    "ActorName" TEXT NOT NULL,
                    "Details" TEXT NOT NULL,
                    "IpAddress" TEXT NOT NULL,
                    "IsSuspicious" INTEGER NOT NULL,
                    "Severity" TEXT NOT NULL,
                    "AnomalyReason" TEXT NULL,
                    "AcknowledgedAtUtc" TEXT NULL,
                    "CreatedAtUtc" TEXT NOT NULL,
                    CONSTRAINT "FK_CouponMovements_Businesses_BusinessId" FOREIGN KEY ("BusinessId") REFERENCES "Businesses" ("Id") ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS "IX_CouponMovements_BusinessId_CreatedAtUtc" ON "CouponMovements" ("BusinessId", "CreatedAtUtc");
                CREATE INDEX IF NOT EXISTS "IX_CouponMovements_BusinessId_IsSuspicious_AcknowledgedAtUtc" ON "CouponMovements" ("BusinessId", "IsSuspicious", "AcknowledgedAtUtc");
            """);
            return;
        }

        if (db.Database.IsNpgsql())
        {
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS "CouponSettings" (
                    "BusinessId" UUID NOT NULL PRIMARY KEY REFERENCES "Businesses" ("Id") ON DELETE CASCADE,
                    "ReferralCouponsEnabled" BOOLEAN NOT NULL,
                    "ReferrerDiscountPercent" INTEGER NOT NULL,
                    "ReferredDiscountPercent" INTEGER NOT NULL,
                    "DefaultValidityDays" INTEGER NOT NULL,
                    "UpdatedAtUtc" TIMESTAMPTZ NOT NULL
                );

                CREATE TABLE IF NOT EXISTS "CustomerCoupons" (
                    "Id" UUID NOT NULL PRIMARY KEY,
                    "BusinessId" UUID NOT NULL REFERENCES "Businesses" ("Id") ON DELETE CASCADE,
                    "CustomerAccountId" UUID NOT NULL REFERENCES "CustomerAccounts" ("Id") ON DELETE NO ACTION,
                    "Code" VARCHAR(32) NOT NULL,
                    "QrToken" VARCHAR(128) NOT NULL,
                    "Title" VARCHAR(140) NOT NULL,
                    "Description" VARCHAR(300) NOT NULL,
                    "DiscountType" VARCHAR(20) NOT NULL,
                    "DiscountValue" NUMERIC(10, 2) NOT NULL,
                    "SourceType" VARCHAR(30) NOT NULL,
                    "RelatedCustomerAccountId" UUID NULL,
                    "RelatedBookingId" UUID NULL,
                    "Status" VARCHAR(20) NOT NULL,
                    "ExpiresAtUtc" TIMESTAMPTZ NULL,
                    "CreatedAtUtc" TIMESTAMPTZ NOT NULL,
                    "RedeemedAtUtc" TIMESTAMPTZ NULL,
                    "RedeemedByUserId" UUID NULL,
                    "RevokedAtUtc" TIMESTAMPTZ NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_CustomerCoupons_BusinessId_Code" ON "CustomerCoupons" ("BusinessId", "Code");
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_CustomerCoupons_QrToken" ON "CustomerCoupons" ("QrToken");
                CREATE INDEX IF NOT EXISTS "IX_CustomerCoupons_BusinessId_CustomerAccountId_Status" ON "CustomerCoupons" ("BusinessId", "CustomerAccountId", "Status");

                CREATE TABLE IF NOT EXISTS "CouponReferralGrants" (
                    "Id" UUID NOT NULL PRIMARY KEY,
                    "BusinessId" UUID NOT NULL REFERENCES "Businesses" ("Id") ON DELETE CASCADE,
                    "ReferrerCustomerId" UUID NOT NULL,
                    "ReferredCustomerId" UUID NULL,
                    "ReferredPhoneDigits" VARCHAR(30) NOT NULL,
                    "ReferrerCouponId" UUID NULL,
                    "ReferredCouponId" UUID NULL,
                    "Source" VARCHAR(30) NOT NULL,
                    "CreatedAtUtc" TIMESTAMPTZ NOT NULL
                );
                CREATE INDEX IF NOT EXISTS "IX_CouponReferralGrants_BusinessId_ReferredCustomerId" ON "CouponReferralGrants" ("BusinessId", "ReferredCustomerId");
                CREATE INDEX IF NOT EXISTS "IX_CouponReferralGrants_BusinessId_ReferredPhoneDigits" ON "CouponReferralGrants" ("BusinessId", "ReferredPhoneDigits");

                CREATE TABLE IF NOT EXISTS "CouponMovements" (
                    "Id" UUID NOT NULL PRIMARY KEY,
                    "BusinessId" UUID NOT NULL REFERENCES "Businesses" ("Id") ON DELETE CASCADE,
                    "CouponId" UUID NULL,
                    "CouponCode" VARCHAR(32) NOT NULL,
                    "CustomerAccountId" UUID NULL,
                    "CustomerNameSnapshot" VARCHAR(120) NOT NULL,
                    "MovementType" VARCHAR(40) NOT NULL,
                    "DiscountValue" NUMERIC(10, 2) NULL,
                    "ActorType" VARCHAR(20) NOT NULL,
                    "ActorUserId" UUID NULL,
                    "ActorName" VARCHAR(120) NOT NULL,
                    "Details" VARCHAR(500) NOT NULL,
                    "IpAddress" VARCHAR(64) NOT NULL,
                    "IsSuspicious" BOOLEAN NOT NULL,
                    "Severity" VARCHAR(20) NOT NULL,
                    "AnomalyReason" VARCHAR(300) NULL,
                    "AcknowledgedAtUtc" TIMESTAMPTZ NULL,
                    "CreatedAtUtc" TIMESTAMPTZ NOT NULL
                );
                CREATE INDEX IF NOT EXISTS "IX_CouponMovements_BusinessId_CreatedAtUtc" ON "CouponMovements" ("BusinessId", "CreatedAtUtc");
                CREATE INDEX IF NOT EXISTS "IX_CouponMovements_BusinessId_IsSuspicious_AcknowledgedAtUtc" ON "CouponMovements" ("BusinessId", "IsSuspicious", "AcknowledgedAtUtc");
            """);
        }
    }

    private static async Task EnsureLoyaltySchemaAsync(AppDbContext db)
    {
        if (db.Database.IsSqlServer())
        {
            await db.Database.ExecuteSqlRawAsync("""
                IF COL_LENGTH('dbo.Campaigns', 'IsFeaturedPermanent') IS NULL
                BEGIN
                    ALTER TABLE [dbo].[Campaigns] ADD [IsFeaturedPermanent] BIT NOT NULL CONSTRAINT [DF_Campaigns_IsFeaturedPermanent] DEFAULT (0);
                END;

                IF COL_LENGTH('dbo.Campaigns', 'MidMilestonePercent') IS NULL
                BEGIN
                    ALTER TABLE [dbo].[Campaigns] ADD [MidMilestonePercent] INT NOT NULL CONSTRAINT [DF_Campaigns_MidMilestonePercent] DEFAULT (20);
                END;

                IF COL_LENGTH('dbo.Campaigns', 'MidMilestoneValidityDays') IS NULL
                BEGIN
                    ALTER TABLE [dbo].[Campaigns] ADD [MidMilestoneValidityDays] INT NOT NULL CONSTRAINT [DF_Campaigns_MidMilestoneValidityDays] DEFAULT (30);
                END;

                IF OBJECT_ID(N'dbo.LoyaltyMilestoneGrants', N'U') IS NULL
                BEGIN
                    CREATE TABLE [dbo].[LoyaltyMilestoneGrants] (
                        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_LoyaltyMilestoneGrants] PRIMARY KEY,
                        [BusinessId] UNIQUEIDENTIFIER NOT NULL,
                        [CampaignId] UNIQUEIDENTIFIER NOT NULL,
                        [CustomerAccountId] UNIQUEIDENTIFIER NOT NULL,
                        [CycleNumber] INT NOT NULL,
                        [MilestoneStep] INT NOT NULL,
                        [CouponId] UNIQUEIDENTIFIER NOT NULL,
                        [DiscountPercent] INT NOT NULL,
                        [CreatedAtUtc] DATETIME2 NOT NULL,
                        CONSTRAINT [FK_LoyaltyMilestoneGrants_Businesses_BusinessId] FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses] ([Id]) ON DELETE CASCADE
                    );
                    CREATE UNIQUE INDEX [IX_LoyaltyMilestoneGrants_UniqueCycleStep]
                        ON [dbo].[LoyaltyMilestoneGrants] ([BusinessId], [CampaignId], [CustomerAccountId], [CycleNumber], [MilestoneStep]);
                    CREATE INDEX [IX_LoyaltyMilestoneGrants_BusinessId_CustomerAccountId]
                        ON [dbo].[LoyaltyMilestoneGrants] ([BusinessId], [CustomerAccountId]);
                END;
            """);
            return;
        }

        if (db.Database.IsSqlite())
        {
            var conn = db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open)
                await conn.OpenAsync();

            var cols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = "PRAGMA table_info(\"Campaigns\");";
                using var reader = await cmd.ExecuteReaderAsync();
                while (await reader.ReadAsync())
                {
                    cols.Add(reader.GetString(1));
                }
            }

            if (!cols.Contains("IsFeaturedPermanent"))
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE \"Campaigns\" ADD COLUMN \"IsFeaturedPermanent\" INTEGER NOT NULL DEFAULT 0;");
            if (!cols.Contains("MidMilestonePercent"))
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE \"Campaigns\" ADD COLUMN \"MidMilestonePercent\" INTEGER NOT NULL DEFAULT 20;");
            if (!cols.Contains("MidMilestoneValidityDays"))
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE \"Campaigns\" ADD COLUMN \"MidMilestoneValidityDays\" INTEGER NOT NULL DEFAULT 30;");

            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS "LoyaltyMilestoneGrants" (
                    "Id" TEXT NOT NULL CONSTRAINT "PK_LoyaltyMilestoneGrants" PRIMARY KEY,
                    "BusinessId" TEXT NOT NULL,
                    "CampaignId" TEXT NOT NULL,
                    "CustomerAccountId" TEXT NOT NULL,
                    "CycleNumber" INTEGER NOT NULL,
                    "MilestoneStep" INTEGER NOT NULL,
                    "CouponId" TEXT NOT NULL,
                    "DiscountPercent" INTEGER NOT NULL,
                    "CreatedAtUtc" TEXT NOT NULL,
                    CONSTRAINT "FK_LoyaltyMilestoneGrants_Businesses_BusinessId" FOREIGN KEY ("BusinessId") REFERENCES "Businesses" ("Id") ON DELETE CASCADE
                );
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_LoyaltyMilestoneGrants_UniqueCycleStep"
                    ON "LoyaltyMilestoneGrants" ("BusinessId", "CampaignId", "CustomerAccountId", "CycleNumber", "MilestoneStep");
                CREATE INDEX IF NOT EXISTS "IX_LoyaltyMilestoneGrants_BusinessId_CustomerAccountId"
                    ON "LoyaltyMilestoneGrants" ("BusinessId", "CustomerAccountId");
            """);
            return;
        }

        if (db.Database.IsNpgsql())
        {
            await db.Database.ExecuteSqlRawAsync("""
                ALTER TABLE "Campaigns" ADD COLUMN IF NOT EXISTS "IsFeaturedPermanent" BOOLEAN NOT NULL DEFAULT FALSE;
                ALTER TABLE "Campaigns" ADD COLUMN IF NOT EXISTS "MidMilestonePercent" INTEGER NOT NULL DEFAULT 20;
                ALTER TABLE "Campaigns" ADD COLUMN IF NOT EXISTS "MidMilestoneValidityDays" INTEGER NOT NULL DEFAULT 30;

                CREATE TABLE IF NOT EXISTS "LoyaltyMilestoneGrants" (
                    "Id" UUID NOT NULL PRIMARY KEY,
                    "BusinessId" UUID NOT NULL REFERENCES "Businesses" ("Id") ON DELETE CASCADE,
                    "CampaignId" UUID NOT NULL,
                    "CustomerAccountId" UUID NOT NULL,
                    "CycleNumber" INTEGER NOT NULL,
                    "MilestoneStep" INTEGER NOT NULL,
                    "CouponId" UUID NOT NULL,
                    "DiscountPercent" INTEGER NOT NULL,
                    "CreatedAtUtc" TIMESTAMPTZ NOT NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_LoyaltyMilestoneGrants_UniqueCycleStep"
                    ON "LoyaltyMilestoneGrants" ("BusinessId", "CampaignId", "CustomerAccountId", "CycleNumber", "MilestoneStep");
                CREATE INDEX IF NOT EXISTS "IX_LoyaltyMilestoneGrants_BusinessId_CustomerAccountId"
                    ON "LoyaltyMilestoneGrants" ("BusinessId", "CustomerAccountId");
            """);
        }
    }

    private static async Task EnsureFeaturedLoyaltyCampaignsAsync(AppDbContext db)
    {
        var businesses = await db.Businesses.AsNoTracking().ToListAsync();
        var added = false;

        foreach (var biz in businesses)
        {
            var exists = await db.Campaigns.AnyAsync(c =>
                c.BusinessId == biz.Id &&
                (c.IsFeaturedPermanent || c.Mode == CampaignModes.LoyaltyCard));
            if (exists) continue;

            db.Campaigns.Add(new Campaign
            {
                BusinessId = biz.Id,
                Title = "Tarjeta de Puntos · 10 Cortes",
                Description = "Completa tus citas y llena tus 10 sellos. Al 5º corte recibes un cupón regalo automático en tu bolsa QR y al 10º corte ¡tu próximo corte es gratis!",
                Mode = CampaignModes.LoyaltyCard,
                MetricType = CampaignMetrics.Visits,
                TargetValue = 10,
                TopCount = 3,
                MidMilestonePercent = 20,
                RewardTitle = "Corte 5: 20% OFF · Corte 10: Corte Gratis",
                RewardDetails = "Al completar el corte 5 y el corte 10, tus cupones únicos QR se agregan automáticamente a tu bolsa.",
                StartDate = new DateOnly(2025, 1, 1),
                EndDate = new DateOnly(2099, 12, 31),
                AutoEnroll = true,
                IsActive = true,
                IsFeaturedPermanent = true,
            });
            added = true;
        }

        if (added)
        {
            await db.SaveChangesAsync();
        }
    }
}
