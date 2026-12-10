using System.Threading.Channels;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// Keeps <see cref="IHomeNetworkState"/> true while the PC is still in the home network (spec B002, plan 1.1, "Checking the network
/// while the service runs"). It asks at launch, on every change of the addresses of the PC and every five seconds; the question
/// (<see cref="HomeNetworkVerifier"/>) runs apart and is given five seconds, a silent or slow router counts as "not confirmed". When the
/// router answers as the remembered one again, the access returns by itself. It works only for a plan with a home address; it
/// puts no address and no MAC in the log (plan, amendment 10).
/// </summary>
public sealed partial class HomeNetworkWatch(
    ListenPlan plan,
    HomeNetworkVerifier verifier,
    IHomeNetworkState state,
    INetworkChanges changes,
    TimeProvider time,
    ILogger<HomeNetworkWatch> logger) : BackgroundService
{
    /// <summary>How often the network is asked when nothing has changed. Chosen on probe 028: a poll every 5 s loses no packets.</summary>
    public static readonly TimeSpan Period = TimeSpan.FromSeconds(5);

    /// <summary>The longest one question may take; later the answer is "no".</summary>
    public static readonly TimeSpan Limit = TimeSpan.FromSeconds(5);

    // Read and written by the loop alone: the rounds follow one another.
    private bool _failing;

    /// <inheritdoc />
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (plan.Home is not { } home)
        {
            return;
        }

        // One wake-up is enough however many changes come at once.
        var wake = Channel.CreateBounded<bool>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });
        using IDisposable subscription = changes.Subscribe(() => wake.Writer.TryWrite(true));
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                await CheckAsync(home, stoppingToken);
                await WaitAsync(wake.Reader, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // The service stops.
        }
    }

    private async Task WaitAsync(ChannelReader<bool> wake, CancellationToken stoppingToken)
    {
        using var either = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
        var period = Task.Delay(Period, time, either.Token);
        Task change = wake.WaitToReadAsync(either.Token).AsTask();
        await Task.WhenAny(period, change);
        await either.CancelAsync();
        // The change that woke the loop (and any that came with it) is answered by the check that follows.
        while (wake.TryRead(out _))
        {
        }
    }

    private async Task CheckAsync(HomeNetwork home, CancellationToken stoppingToken)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
        Task<Answer> question = Task.Run(() => Ask(home), CancellationToken.None);
        var expired = Task.Delay(Limit, time, limit.Token);
        Task first = await Task.WhenAny(question, expired);
        await limit.CancelAsync();
        // The service stops while the question is on its way: that is no loss of the network, so nothing is closed and nothing is
        // written; the loop ends as it does on any stop.
        stoppingToken.ThrowIfCancellationRequested();
        // A question that is still hanging is left to finish by itself; its late answer is not read.
        Answer answer = first == question ? question.Result : default;
        bool confirmed = answer.Confirmed;
        if (first == question)
        {
            LogFailure(answer.Failure);
        }

        bool was = state.IsConfirmed;
        if (confirmed)
        {
            state.Confirm();
        }
        else
        {
            state.Revoke();
        }

        if (was && !confirmed)
        {
            LogClosed(logger);
        }
        else if (!was && confirmed)
        {
            LogOpened(logger);
        }
    }

    // Whatever goes wrong in the question is an answer "no": an exception here would stop the whole service, and "no" only closes the
    // home address. The type of what went wrong is kept for the log (never its message: it may hold an address).
    private Answer Ask(HomeNetwork home)
    {
        try
        {
            return new Answer(verifier.IsStillHome(home), null);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            return new Answer(false, e.GetType().Name);
        }
    }

    // One line per fault, not one per round: a fault that goes on is written when it begins, and again after an answer without one.
    private void LogFailure(string? failure)
    {
        if (failure is not null && !_failing)
        {
            LogFailed(logger, failure);
        }

        _failing = failure is not null;
    }

    private readonly record struct Answer(bool Confirmed, string? Failure);

    [LoggerMessage(
        Level = LogLevel.Warning,
        Message = "The check of the home network failed with {ExceptionType}: counted as not confirmed")]
    private static partial void LogFailed(ILogger logger, string exceptionType);

    [LoggerMessage(
        Level = LogLevel.Warning,
        Message = "The home network is not confirmed:the home address is closed until the router answers as remembered")]
    private static partial void LogClosed(ILogger logger);

    [LoggerMessage(Level = LogLevel.Information, Message = "The home network is confirmed again: the home address is open")]
    private static partial void LogOpened(ILogger logger);
}
