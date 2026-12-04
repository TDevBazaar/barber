namespace BookingPlatform.Api.Services;

/// <summary>
/// Worker en segundo plano que verifica cada 2 minutos los recordatorios push pendientes
/// (1 día, 2 horas y 30 minutos antes de cada cita activa).
/// </summary>
public class BookingReminderHostedService : BackgroundService
{
    private readonly PushNotificationService _pushService;
    private readonly ILogger<BookingReminderHostedService> _logger;

    public BookingReminderHostedService(
        PushNotificationService pushService,
        ILogger<BookingReminderHostedService> logger)
    {
        _pushService = pushService;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(2));
        do
        {
            try
            {
                var sent = await _pushService.ProcessDueRemindersAsync(stoppingToken);
                if (sent > 0)
                {
                    _logger.LogInformation("BookingReminderHostedService sent {Count} push reminder(s).", sent);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error processing due booking push reminders.");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
