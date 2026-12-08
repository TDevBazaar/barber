using BookingPlatform.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace BookingPlatform.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public DbSet<Business> Businesses => Set<Business>();
    public DbSet<User> Users => Set<User>();
    public DbSet<StaffMember> StaffMembers => Set<StaffMember>();
    public DbSet<ServiceItem> Services => Set<ServiceItem>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<ScheduleBlock> ScheduleBlocks => Set<ScheduleBlock>();
    public DbSet<CustomerAccount> CustomerAccounts => Set<CustomerAccount>();
    public DbSet<Campaign> Campaigns => Set<Campaign>();
    public DbSet<CampaignEnrollment> CampaignEnrollments => Set<CampaignEnrollment>();
    public DbSet<CampaignBonusEvent> CampaignBonusEvents => Set<CampaignBonusEvent>();
    public DbSet<PushVapidConfig> PushVapidConfigs => Set<PushVapidConfig>();
    public DbSet<BookingPushSubscription> BookingPushSubscriptions => Set<BookingPushSubscription>();
    public DbSet<CouponSettings> CouponSettings => Set<CouponSettings>();
    public DbSet<CustomerCoupon> CustomerCoupons => Set<CustomerCoupon>();
    public DbSet<CouponReferralGrant> CouponReferralGrants => Set<CouponReferralGrant>();
    public DbSet<CouponMovement> CouponMovements => Set<CouponMovement>();
    public DbSet<LoyaltyMilestoneGrant> LoyaltyMilestoneGrants => Set<LoyaltyMilestoneGrant>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Business>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.Slug).IsUnique();
            e.Property(x => x.Slug).HasMaxLength(80).IsRequired();
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.BusinessType).HasMaxLength(40).IsRequired();
            e.Property(x => x.Tagline).HasMaxLength(240);
            e.Property(x => x.Address).HasMaxLength(200);
            e.Property(x => x.AddressDetails).HasMaxLength(220);
            e.Property(x => x.Phone).HasMaxLength(40);
            e.Property(x => x.WhatsappNumber).HasMaxLength(30);
            e.Property(x => x.Currency).HasMaxLength(10);
            e.Property(x => x.TimeZone).HasMaxLength(60);
            e.Property(x => x.StaffLabelSingular).HasMaxLength(40);
            e.Property(x => x.StaffLabelPlural).HasMaxLength(40);
            e.Property(x => x.WorkDaysCsv).HasMaxLength(30);
            e.Property(x => x.AllowedOriginsCsv).HasMaxLength(1000);
        });

        modelBuilder.Entity<User>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.Email).IsUnique();
            e.Property(x => x.Email).HasMaxLength(160).IsRequired();
            e.Property(x => x.FullName).HasMaxLength(120).IsRequired();
            e.Property(x => x.Role).HasMaxLength(30).IsRequired();
            e.HasOne(x => x.Business)
                .WithMany(b => b.Users)
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<StaffMember>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.SortOrder });
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.Property(x => x.Specialty).HasMaxLength(160);
            e.Property(x => x.Bio).HasMaxLength(320);
            e.Property(x => x.WorkDaysCsv).HasMaxLength(30);
            e.HasOne(x => x.Business)
                .WithMany(b => b.StaffMembers)
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ServiceItem>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.SortOrder });
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.BadgeText).HasMaxLength(60);
            e.Property(x => x.Description).HasMaxLength(500);
            e.Property(x => x.Price).HasPrecision(12, 2);
            e.HasOne(x => x.Business)
                .WithMany(b => b.Services)
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Booking>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.Date, x.StartTime });
            // Impide reservas activas duplicadas en la misma hora y profesional (compatible con SQLite y PostgreSQL)
            e.HasIndex(x => new { x.BusinessId, x.StaffMemberId, x.Date, x.StartTime })
                .IsUnique()
                .HasFilter("\"Status\" <> 'cancelled'");

            e.Property(x => x.Code).HasMaxLength(24).IsRequired();
            e.Property(x => x.ServiceNameSnapshot).HasMaxLength(160).IsRequired();
            e.Property(x => x.ExtrasSummary).HasMaxLength(240);
            e.Property(x => x.TotalPrice).HasPrecision(12, 2);
            e.Property(x => x.Currency).HasMaxLength(10);
            e.Property(x => x.StaffNameSnapshot).HasMaxLength(100);
            e.Property(x => x.ClientName).HasMaxLength(120).IsRequired();
            e.Property(x => x.ClientPhone).HasMaxLength(40).IsRequired();
            e.Property(x => x.Notes).HasMaxLength(500);
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();

            e.HasOne(x => x.Business)
                .WithMany(b => b.Bookings)
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);

            e.HasOne(x => x.StaffMember)
                .WithMany(s => s.Bookings)
                .HasForeignKey(x => x.StaffMemberId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.ServiceItem)
                .WithMany()
                .HasForeignKey(x => x.ServiceItemId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.CustomerAccount)
                .WithMany()
                .HasForeignKey(x => x.CustomerAccountId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.ReferredByCustomer)
                .WithMany()
                .HasForeignKey(x => x.ReferredByCustomerId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasIndex(x => x.CustomerAccountId);
            e.HasIndex(x => x.ReferredByCustomerId);
        });

        modelBuilder.Entity<CustomerAccount>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.Email }).IsUnique();
            e.HasIndex(x => new { x.BusinessId, x.ReferralCode }).IsUnique();
            e.Property(x => x.FullName).HasMaxLength(120).IsRequired();
            e.Property(x => x.Email).HasMaxLength(160).IsRequired();
            e.Property(x => x.Phone).HasMaxLength(40);
            e.Property(x => x.ReferralCode).HasMaxLength(24).IsRequired();
            e.HasOne(x => x.Business)
                .WithMany()
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Campaign>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.StartDate, x.EndDate });
            e.Property(x => x.Title).HasMaxLength(140).IsRequired();
            e.Property(x => x.Description).HasMaxLength(600);
            e.Property(x => x.Mode).HasMaxLength(20).IsRequired();
            e.Property(x => x.MetricType).HasMaxLength(20).IsRequired();
            e.Property(x => x.TargetValue).HasPrecision(12, 2);
            e.Property(x => x.RewardTitle).HasMaxLength(160);
            e.Property(x => x.RewardDetails).HasMaxLength(500);
            e.HasOne(x => x.Business)
                .WithMany()
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CampaignEnrollment>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.CampaignId, x.CustomerAccountId }).IsUnique();
            e.HasOne(x => x.Campaign)
                .WithMany(c => c.Enrollments)
                .HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.CustomerAccount)
                .WithMany()
                .HasForeignKey(x => x.CustomerAccountId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<CampaignBonusEvent>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.CampaignId });
            e.Property(x => x.MetricType).HasMaxLength(20).IsRequired();
            e.Property(x => x.Amount).HasPrecision(12, 2);
            e.Property(x => x.Note).HasMaxLength(200);
            e.HasOne(x => x.Campaign)
                .WithMany()
                .HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.CustomerAccount)
                .WithMany()
                .HasForeignKey(x => x.CustomerAccountId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ScheduleBlock>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.Date });
            e.Property(x => x.Reason).HasMaxLength(200);
            e.HasOne(x => x.Business)
                .WithMany(b => b.ScheduleBlocks)
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.StaffMember)
                .WithMany(s => s.ScheduleBlocks)
                .HasForeignKey(x => x.StaffMemberId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<PushVapidConfig>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.PublicKey).HasMaxLength(200).IsRequired();
            e.Property(x => x.PrivateKey).HasMaxLength(200).IsRequired();
            e.Property(x => x.Subject).HasMaxLength(200).IsRequired();
        });

        modelBuilder.Entity<BookingPushSubscription>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.BookingId });
            e.HasIndex(x => x.IsActive);
            e.Property(x => x.BookingCode).HasMaxLength(24).IsRequired();
            e.Property(x => x.Endpoint).HasMaxLength(1000).IsRequired();
            e.Property(x => x.P256dh).HasMaxLength(200).IsRequired();
            e.Property(x => x.Auth).HasMaxLength(200).IsRequired();
            e.HasOne(x => x.Business)
                .WithMany()
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Booking)
                .WithMany()
                .HasForeignKey(x => x.BookingId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<CouponSettings>(e =>
        {
            e.HasKey(x => x.BusinessId);
            e.HasOne(x => x.Business)
                .WithMany()
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CustomerCoupon>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.Code }).IsUnique();
            e.HasIndex(x => x.QrToken).IsUnique();
            e.HasIndex(x => new { x.BusinessId, x.CustomerAccountId, x.Status });
            e.Property(x => x.Code).HasMaxLength(32).IsRequired();
            e.Property(x => x.QrToken).HasMaxLength(128).IsRequired();
            e.Property(x => x.Title).HasMaxLength(140).IsRequired();
            e.Property(x => x.Description).HasMaxLength(300);
            e.Property(x => x.DiscountType).HasMaxLength(20).IsRequired();
            e.Property(x => x.DiscountValue).HasPrecision(10, 2);
            e.Property(x => x.SourceType).HasMaxLength(30).IsRequired();
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.HasOne(x => x.Business)
                .WithMany()
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.CustomerAccount)
                .WithMany()
                .HasForeignKey(x => x.CustomerAccountId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<CouponReferralGrant>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.ReferredCustomerId });
            e.HasIndex(x => new { x.BusinessId, x.ReferredPhoneDigits });
            e.Property(x => x.ReferredPhoneDigits).HasMaxLength(30);
            e.Property(x => x.Source).HasMaxLength(30).IsRequired();
            e.HasOne(x => x.Business)
                .WithMany()
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CouponMovement>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.CreatedAtUtc });
            e.HasIndex(x => new { x.BusinessId, x.IsSuspicious, x.AcknowledgedAtUtc });
            e.Property(x => x.CouponCode).HasMaxLength(32);
            e.Property(x => x.CustomerNameSnapshot).HasMaxLength(120);
            e.Property(x => x.MovementType).HasMaxLength(40).IsRequired();
            e.Property(x => x.DiscountValue).HasPrecision(10, 2);
            e.Property(x => x.ActorType).HasMaxLength(20).IsRequired();
            e.Property(x => x.ActorName).HasMaxLength(120);
            e.Property(x => x.Details).HasMaxLength(500);
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.Property(x => x.Severity).HasMaxLength(20).IsRequired();
            e.Property(x => x.AnomalyReason).HasMaxLength(300);
            e.HasOne(x => x.Business)
                .WithMany()
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<LoyaltyMilestoneGrant>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BusinessId, x.CampaignId, x.CustomerAccountId, x.CycleNumber, x.MilestoneStep }).IsUnique();
            e.HasIndex(x => new { x.BusinessId, x.CustomerAccountId });
            e.HasOne(x => x.Business)
                .WithMany()
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
