using System.Text;
using System.Threading.RateLimiting;
using BookingPlatform.Api.Data;
using BookingPlatform.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// 1. Base de datos intercambiable: SQLite (dev), SQL Server (Somee/prod) o PostgreSQL
var dbProvider = (builder.Configuration["DatabaseProvider"] ?? "Sqlite").Trim();
builder.Services.AddDbContext<AppDbContext>(options =>
{
    if (dbProvider.Equals("SqlServer", StringComparison.OrdinalIgnoreCase) ||
        dbProvider.Equals("MsSql", StringComparison.OrdinalIgnoreCase))
    {
        var sqlConn = builder.Configuration.GetConnectionString("SqlServer")
            ?? throw new InvalidOperationException("Falta ConnectionStrings:SqlServer.");
        options.UseSqlServer(sqlConn, sql => sql.EnableRetryOnFailure(3));
    }
    else if (dbProvider.Equals("PostgreSQL", StringComparison.OrdinalIgnoreCase))
    {
        var pgConn = builder.Configuration.GetConnectionString("PostgreSQL")
            ?? throw new InvalidOperationException("Falta ConnectionStrings:PostgreSQL.");
        options.UseNpgsql(pgConn);
    }
    else
    {
        var sqliteConn = builder.Configuration.GetConnectionString("Sqlite") ?? "Data Source=booking-platform.db";
        options.UseSqlite(sqliteConn);
    }
});

// 2. Servicios de dominio, notificaciones push (Web Push VAPID) y autenticación JWT
builder.Services.AddHttpClient("WebPush", client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
});
builder.Services.AddScoped<JwtTokenService>();
builder.Services.AddScoped<BookingService>();
builder.Services.AddScoped<CampaignService>();
builder.Services.AddScoped<CouponService>();
builder.Services.AddSingleton<PushNotificationService>();
builder.Services.AddHostedService<BookingReminderHostedService>();

var jwtSecret = builder.Configuration["Jwt:SecretKey"]
    ?? throw new InvalidOperationException("Falta Jwt:SecretKey en appsettings.json.");
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "BookingPlatform.Api";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "BookingPlatform.Clients";

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
            ClockSkew = TimeSpan.FromMinutes(1),
        };
    });

builder.Services.AddAuthorization();

// 3. Rate Limiting anti-spam en creación pública de citas
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddFixedWindowLimiter("publicBooking", limiter =>
    {
        limiter.PermitLimit = 20;
        limiter.Window = TimeSpan.FromMinutes(1);
        limiter.QueueLimit = 0;
    });
});

// 4. CORS flexible para frontends personalizados multi-dominio + pruebas locales (incl. file://)
builder.Services.AddCors(options =>
{
    options.AddPolicy("MultiTenantFrontends", policy =>
    {
        policy
            .AllowAnyOrigin()
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

// Crear base de datos y semilla inicial (SuperAdmin + 3N1K Barber) al arrancar
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await DbSeeder.SeedAsync(db, app.Configuration);
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors("MultiTenantFrontends");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/", () => Results.Ok(new
{
    ok = true,
    service = "BookingPlatform.Api",
    status = "running",
})).ExcludeFromDescription();

app.MapGet("/api/health", (PushNotificationService push) =>
{
    push.TriggerDueCheckIfStale();
    return Results.Ok(new
    {
        ok = true,
        service = "BookingPlatform.Api",
        databaseProvider = dbProvider,
        utcTime = DateTime.UtcNow,
    });
});

// Panel privado de SuperAdmin servido directamente por la API (no expuesto en webs clientes)
var superAdminRoute = (app.Configuration["SuperAdminUiRoute"] ?? "/superadmin").Trim();
if (!superAdminRoute.StartsWith('/')) superAdminRoute = "/" + superAdminRoute;
var superAdminHtmlPath = Path.Combine(AppContext.BaseDirectory, "SuperAdminUi", "index.html");

app.MapGet(superAdminRoute, () =>
{
    if (!File.Exists(superAdminHtmlPath))
        return Results.NotFound("Consola SuperAdmin no encontrada.");
    return Results.File(superAdminHtmlPath, "text/html; charset=utf-8");
}).ExcludeFromDescription();

app.MapControllers();

app.Run();
