using Atlas.Api.Platform.Background;
using Atlas.Application.Features.Cards;
using Atlas.Infrastructure.Settings;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using RescanCommand = Atlas.Application.Features.Cards.RescanCards.Command;

namespace Atlas.Tests.Platform;

/// <summary>
/// The day of the loop of the background checks and the wait for the next card come from one reading of the clock (GPT, fifth diff
/// check): a midnight that falls between two readings must not leave the loop in the old day waiting for the midnight after the new
/// one. The clock jumps from 23:59:59 to 00:00:01 at a given reading; whatever reading that is, the worker never waits past the
/// midnight of the day it stands in.
/// </summary>
public sealed class VerificationWorkerClockTests
{
    private static readonly DateTimeOffset Before = new(2026, 12, 11, 23, 59, 59, TimeSpan.Zero);
    private static readonly DateTimeOffset After = new(2026, 12, 12, 0, 0, 1, TimeSpan.Zero);

    [Theory]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    public async Task The_wait_for_a_card_ends_at_the_midnight_of_the_day_the_loop_stands_in(int jumpAtReading)
    {
        var sender = new RescanSender();
        var consumer = new FirstWaitConsumer(() => sender.Rescans);
        await using ServiceProvider services = new ServiceCollection().AddSingleton<ISender>(sender).BuildServiceProvider();
        using var worker = new VerificationWorker(
            consumer,
            services.GetRequiredService<IServiceScopeFactory>(),
            Options.Create(new AtlasOptions()),
            new JumpingClock(jumpAtReading),
            NullLogger<VerificationWorker>.Instance);

        await worker.StartAsync(TestContext.Current.CancellationToken);
        (TimeSpan wait, int rescans) = await consumer.First.Task.WaitAsync(TimeSpan.FromSeconds(10), TestContext.Current.CancellationToken);
        await worker.StopAsync(TestContext.Current.CancellationToken);

        // In the old day (one scan, at the start) the midnight is a second away; in the new day (scanned again) it is a day away.
        TimeSpan expected = rescans == 1 ? TimeSpan.FromSeconds(1) : TimeSpan.FromDays(1) - TimeSpan.FromSeconds(1);
        Assert.Equal(expected, wait);
    }

    // TD-47 (GPT, tenth check, finding 3): midnight comes while the scan at the start runs. The scan counted the attempts of the old
    // day, so the loop stands in the old day and scans again at once, in the new one, before it waits for a card.
    [Fact]
    public async Task A_midnight_inside_the_scan_makes_the_loop_scan_again_before_it_waits()
    {
        var clock = new SetClock { Now = Before };
        var sender = new RescanSender { OnFirstRescan = () => clock.Now = After };
        var consumer = new FirstWaitConsumer(() => sender.Rescans);
        await using ServiceProvider services = new ServiceCollection().AddSingleton<ISender>(sender).BuildServiceProvider();
        using var worker = new VerificationWorker(
            consumer,
            services.GetRequiredService<IServiceScopeFactory>(),
            Options.Create(new AtlasOptions()),
            clock,
            NullLogger<VerificationWorker>.Instance);

        await worker.StartAsync(TestContext.Current.CancellationToken);
        (TimeSpan wait, int rescans) = await consumer.First.Task.WaitAsync(TimeSpan.FromSeconds(10), TestContext.Current.CancellationToken);
        await worker.StopAsync(TestContext.Current.CancellationToken);

        Assert.Equal(2, rescans);
        Assert.Equal(TimeSpan.FromDays(1) - TimeSpan.FromSeconds(1), wait);
    }

    // A clock in UTC that reads what it is set to.
    private sealed class SetClock : TimeProvider
    {
        private long _ticks;

        public DateTimeOffset Now
        {
            get => new(Volatile.Read(ref _ticks), TimeSpan.Zero);
            set => Volatile.Write(ref _ticks, value.UtcTicks);
        }

        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;

        public override DateTimeOffset GetUtcNow() => Now;
    }

    // A clock in UTC that reads 23:59:59 until the given reading and 00:00:01 of the next day from it on.
    private sealed class JumpingClock(int jumpAtReading) : TimeProvider
    {
        private int _readings;

        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;

        public override DateTimeOffset GetUtcNow() => Interlocked.Increment(ref _readings) < jumpAtReading ? Before : After;
    }

    // The queue as the worker sees it: the first wait is recorded with the number of scans made by then, and it ends empty; the waits
    // after it last until the worker stops.
    private sealed class FirstWaitConsumer(Func<int> rescans) : IVerificationConsumer
    {
        public TaskCompletionSource<(TimeSpan Wait, int Rescans)> First { get; } =
            new(TaskCreationOptions.RunContinuationsAsynchronously);

        public async Task<VerificationTicket?> TakeAsync(TimeSpan wait, CancellationToken ct)
        {
            if (First.TrySetResult((wait, rescans())))
            {
                return null;
            }

            await Task.Delay(Timeout.Infinite, ct);
            return null;
        }

        public void GiveBack(VerificationTicket ticket)
        {
        }

        public void Complete(VerificationTicket ticket)
        {
        }
    }

    // The sender of the worker: counts the scans, sends nothing else.
    private sealed class RescanSender : ISender
    {
        private int _rescans;

        public int Rescans => Volatile.Read(ref _rescans);

        public Action? OnFirstRescan { get; init; }

        public Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default)
        {
            Assert.IsType<RescanCommand>(request);
            if (Interlocked.Increment(ref _rescans) == 1)
            {
                OnFirstRescan?.Invoke();
            }

            return Task.FromResult((TResponse)(object)0);
        }

        public Task Send<TRequest>(TRequest request, CancellationToken cancellationToken = default)
            where TRequest : IRequest => throw new NotSupportedException();

        public Task<object?> Send(object request, CancellationToken cancellationToken = default) => throw new NotSupportedException();

        public IAsyncEnumerable<TResponse> CreateStream<TResponse>(
            IStreamRequest<TResponse> request, CancellationToken cancellationToken = default) => throw new NotSupportedException();

        public IAsyncEnumerable<object?> CreateStream(object request, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
    }
}
