using System.Net.NetworkInformation;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Platform;

/// <summary>
/// The watch of the home network and its state (spec B002, plan 1.1, "Checking the network while the service runs", amendments 6 and 7):
/// on the made-up adapters of <see cref="StubNetworkAdapters"/>, a clock moved by hand and a change of addresses raised by hand. The
/// service of the watch runs for real on its own thread; the tests wait for what it does, never for time.
/// </summary>
public sealed class HomeNetworkWatchTests : IAsyncLifetime
{
    private static readonly HomeNetwork Home = new HomeNetwork(TestNetwork.HomeAddress, TestNetwork.Router);

    private readonly StubNetworkAdapters _adapters = new StubNetworkAdapters(TestNetwork.Home());

    private readonly ManualTimeProvider _time = new ManualTimeProvider();

    private readonly StubNetworkChanges _changes = new StubNetworkChanges();

    private readonly CapturingLogProvider _logs = new CapturingLogProvider();

    private readonly ILoggerFactory _loggers;

    private HomeNetworkState _state = null!;

    private HomeNetworkWatch _watch = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public HomeNetworkWatchTests() => _loggers = LoggerFactory.Create(builder => builder.AddProvider(_logs));

    public ValueTask InitializeAsync()
    {
        _state = new HomeNetworkState(_time, confirmedAtStart: true);
        _watch = Watch(Home);
        return ValueTask.CompletedTask;
    }

    public async ValueTask DisposeAsync()
    {
        await _watch.StopAsync(CancellationToken.None);
        _watch.Dispose();
        _loggers.Dispose();
        GC.SuppressFinalize(this);
    }

    [Fact]
    public async Task The_watch_asks_at_the_start_and_confirms_a_network_that_answers_as_remembered()
    {
        await _watch.StartAsync(Ct);

        await Eventually(() => _adapters.ResolveCalls >= 1);
        await EventuallyTimers(PeriodTimerOfFirstCheck);
        Assert.True(_state.IsConfirmed);
    }

    // A change of the addresses wakes the watch at once; no time passes in the test.
    [Fact]
    public async Task A_change_of_addresses_makes_the_watch_ask_again_and_another_router_closes_the_home_address()
    {
        await _watch.StartAsync(Ct);
        await EventuallyTimers(PeriodTimerOfFirstCheck);
        _adapters.Answer = _ => TestNetwork.OtherRouter;

        _changes.Raise();

        await Eventually(() => !_state.IsConfirmed);
    }

    [Fact]
    public async Task Without_a_change_the_timer_asks_every_five_seconds()
    {
        await _watch.StartAsync(Ct);
        await EventuallyTimers(PeriodTimerOfFirstCheck);
        int asked = _adapters.ResolveCalls;
        _adapters.Answer = _ => null;

        _time.Advance(HomeNetworkWatch.Period);

        await Eventually(() => _adapters.ResolveCalls > asked);
        await Eventually(() => !_state.IsConfirmed);
    }

    // The question hangs (a router that does not answer, the system that does not return): after the limit the answer is "no".
    [Fact]
    public async Task A_question_that_hangs_closes_the_home_address_after_its_limit()
    {
        using var gate = new ManualResetEventSlim();
        _adapters.Answer = HangUntil(gate);
        await _watch.StartAsync(Ct);
        await Eventually(() => _adapters.ResolveCalls >= 1);
        // The timer of the limit is armed right after the question is started.
        await Eventually(() => _time.PendingTimers >= 1);
        Assert.True(_state.IsConfirmed);

        _time.Advance(HomeNetworkWatch.Limit);

        await Eventually(() => !_state.IsConfirmed);
        gate.Set();
    }

    // A question that fails is an answer "no", and the type of what failed is written once per fault, never its message (it may hold an
    // address) and never on every round.
    [Fact]
    public async Task A_question_that_fails_closes_the_home_address_and_the_type_of_the_failure_is_logged_once_without_its_message()
    {
        await _watch.StartAsync(Ct);
        await EventuallyTimers(PeriodTimerOfFirstCheck);
        _adapters.Answer = _ => throw new InvalidOperationException("the router 192.168.50.1 is 02-00-00-00-00-01");

        _changes.Raise();
        await Eventually(() => !_state.IsConfirmed);
        await EventuallyTimers(PeriodTimerOfFirstCheck + TimersPerCheck);
        _changes.Raise();
        await EventuallyTimers(PeriodTimerOfFirstCheck + (2 * TimersPerCheck));

        string[] faults = [.. Warnings().Where(w => w.Contains(nameof(InvalidOperationException), StringComparison.Ordinal))];
        Assert.Single(faults);
        Assert.DoesNotContain(
            Warnings(), w => w.Contains("192.168", StringComparison.Ordinal) || w.Contains("02-00", StringComparison.Ordinal));
    }

    // After a good answer a new fault is a new transition and is written again.
    [Fact]
    public async Task A_new_failure_after_a_good_answer_is_logged_again()
    {
        await _watch.StartAsync(Ct);
        await EventuallyTimers(PeriodTimerOfFirstCheck);
        _adapters.Answer = _ => throw new InvalidOperationException();
        _changes.Raise();
        await Eventually(() => !_state.IsConfirmed);
        await EventuallyTimers(PeriodTimerOfFirstCheck + TimersPerCheck);
        _adapters.Answer = _ => TestNetwork.Router;
        _changes.Raise();
        await Eventually(() => _state.IsConfirmed);
        await EventuallyTimers(PeriodTimerOfFirstCheck + (2 * TimersPerCheck));
        _adapters.Answer = _ => throw new InvalidOperationException();

        _changes.Raise();

        await Eventually(() => Warnings().Count(w => w.Contains(nameof(InvalidOperationException), StringComparison.Ordinal)) == 2);
    }

    // The service stops while a question is on its way: that is not a loss of the network, and nothing is closed or written about it.
    [Fact]
    public async Task A_stop_during_a_check_neither_closes_the_home_address_nor_warns()
    {
        using var gate = new ManualResetEventSlim();
        _adapters.Answer = HangUntil(gate);
        await _watch.StartAsync(Ct);
        await Eventually(() => _adapters.ResolveCalls >= 1);
        await Eventually(() => _time.PendingTimers >= 1);

        await _watch.StopAsync(CancellationToken.None);

        Assert.True(_state.IsConfirmed);
        Assert.Empty(Warnings());
        gate.Set();
    }

    // The age of a confirmation is measured on the monotonic clock: a step of the wall clock (a change of the time zone, a sync) neither
    // closes the access nor keeps an old confirmation alive.
    [Fact]
    public void The_age_of_a_confirmation_is_read_from_the_timestamp_and_not_from_the_wall_clock()
    {
        var clock = new SteppedClock();
        var state = new HomeNetworkState(clock, confirmedAtStart: true);

        clock.Wall += TimeSpan.FromHours(1);
        Assert.True(state.IsConfirmed);
        clock.Wall -= TimeSpan.FromHours(3);
        Assert.True(state.IsConfirmed);

        clock.Elapsed += HomeNetworkState.Staleness + TimeSpan.FromTicks(1);
        Assert.False(state.IsConfirmed);
        state.Confirm();
        Assert.True(state.IsConfirmed);
    }

    // Even with no watch at all a confirmation grows old: a check that hung without a limit would close the access by the clock alone.
    [Fact]
    public void A_confirmation_older_than_fifteen_seconds_counts_as_none()
    {
        _state.Confirm();
        _time.Advance(HomeNetworkState.Staleness);
        Assert.True(_state.IsConfirmed);

        _time.Advance(TimeSpan.FromTicks(1));

        Assert.False(_state.IsConfirmed);
    }

    [Fact]
    public void A_state_that_starts_without_a_home_address_is_not_confirmed_until_it_is()
    {
        var state = new HomeNetworkState(_time, confirmedAtStart: false);

        Assert.False(state.IsConfirmed);

        state.Confirm();
        Assert.True(state.IsConfirmed);
        state.Revoke();
        Assert.False(state.IsConfirmed);
    }

    // Amendment 6: the access returns by itself once the address is on an adapter, the gateway answers and its MAC is the remembered one.
    [Fact]
    public async Task The_access_returns_by_itself_when_the_remembered_router_answers_again()
    {
        await _watch.StartAsync(Ct);
        await EventuallyTimers(PeriodTimerOfFirstCheck);
        _adapters.Answer = _ => null;
        _changes.Raise();
        await Eventually(() => !_state.IsConfirmed);
        await EventuallyTimers(PeriodTimerOfFirstCheck + TimersPerCheck);

        _adapters.Answer = _ => TestNetwork.Router;
        _time.Advance(HomeNetworkWatch.Period);

        await Eventually(() => _state.IsConfirmed);
    }

    [Fact]
    public async Task The_access_does_not_return_while_the_address_is_gone_from_the_adapters_or_the_router_is_another()
    {
        await _watch.StartAsync(Ct);
        await EventuallyTimers(PeriodTimerOfFirstCheck);
        _adapters.Adapters = [];
        _changes.Raise();
        await Eventually(() => !_state.IsConfirmed);
        await EventuallyTimers(PeriodTimerOfFirstCheck + TimersPerCheck);

        _adapters.Adapters = [TestNetwork.Home()];
        _adapters.Answer = _ => TestNetwork.OtherRouter;
        _time.Advance(HomeNetworkWatch.Period);
        await Eventually(() => _adapters.ResolveCalls >= 2);

        Assert.False(_state.IsConfirmed);
    }

    // Amendment 7: for a plan without a home network the watch does nothing: it asks no one and listens to no change.
    [Fact]
    public async Task The_watch_of_a_plan_without_a_home_network_does_nothing()
    {
        using HomeNetworkWatch idle = Watch(null);

        await idle.StartAsync(Ct);
        await idle.StopAsync(CancellationToken.None);

        Assert.Equal(0, _adapters.ListCalls);
        Assert.Equal(0, _adapters.ResolveCalls);
        Assert.Equal(0, _changes.Subscriptions);
    }

    [Fact]
    public void The_verifier_wants_the_address_on_an_adapter_and_the_remembered_router_behind_it()
    {
        var verifier = new HomeNetworkVerifier(_adapters);

        Assert.True(verifier.IsStillHome(Home));

        _adapters.Answer = _ => TestNetwork.OtherRouter;
        Assert.False(verifier.IsStillHome(Home));

        _adapters.Answer = _ => null;
        Assert.False(verifier.IsStillHome(Home));

        _adapters.Answer = _ => TestNetwork.Router;
        _adapters.Adapters = [TestNetwork.Adapter("Wi-Fi", 9, "10.0.0.8", "10.0.0.1")];
        Assert.False(verifier.IsStillHome(Home));
    }

    private HomeNetworkWatch Watch(HomeNetwork? home)
    {
        var plan = new ListenPlan(
            5090, [System.Net.IPAddress.Loopback], ["localhost"], ["http://localhost:5090"], [], home);
        return new HomeNetworkWatch(
            plan, new HomeNetworkVerifier(_adapters), _state, _changes, _time, _loggers.CreateLogger<HomeNetworkWatch>());
    }

    private IReadOnlyList<string> Warnings() => [.. _logs.Entries().Where(e => e.Level == LogLevel.Warning).Select(e => e.Message)];

    // Every round of the watch makes two timers of the clock: the limit of the question, then the wait for the next round. A test moves
    // the clock only after the wait of the round it expects is there, or the move would pass before the timer it means to fire exists.
    private const int TimersPerCheck = 2;

    private const int PeriodTimerOfFirstCheck = TimersPerCheck;

    private static Func<NetworkAdapter, PhysicalAddress?> HangUntil(ManualResetEventSlim gate)
    {
        PhysicalAddress? Answer(NetworkAdapter adapter)
        {
            gate.Wait(TimeSpan.FromSeconds(30));
            return TestNetwork.Router;
        }

        return Answer;
    }

    private Task EventuallyTimers(int created) => Eventually(() => _time.CreatedTimers >= created);

    // The service of the watch runs on its own thread: the test waits until what it does has happened, for a few real seconds at most.
    private static async Task Eventually(Func<bool> condition)
    {
        DateTime end = DateTime.UtcNow.AddSeconds(10);
        while (!condition())
        {
            Assert.True(DateTime.UtcNow < end, "The watch did not do what the test waits for.");
            await Task.Delay(10, Ct);
        }
    }

    // A clock whose wall time and monotonic timestamp are moved apart by the test.
    private sealed class SteppedClock : TimeProvider
    {
        public DateTimeOffset Wall { get; set; } = new DateTimeOffset(2026, 12, 11, 12, 0, 0, TimeSpan.Zero);

        public TimeSpan Elapsed { get; set; }

        public override long TimestampFrequency => TimeSpan.TicksPerSecond;

        public override DateTimeOffset GetUtcNow() => Wall;

        public override long GetTimestamp() => 1000 + Elapsed.Ticks;
    }

    private sealed class StubNetworkChanges : INetworkChanges
    {
        private readonly List<Action> _handlers = [];

        public int Subscriptions { get; private set; }

        public IDisposable Subscribe(Action onChange)
        {
            lock (_handlers)
            {
                _handlers.Add(onChange);
                Subscriptions++;
            }

            return new Release(this, onChange);
        }

        public void Raise()
        {
            Action[] handlers;
            lock (_handlers)
            {
                handlers = [.. _handlers];
            }

            foreach (Action handler in handlers)
            {
                handler();
            }
        }

        private sealed class Release(StubNetworkChanges owner, Action handler) : IDisposable
        {
            public void Dispose()
            {
                lock (owner._handlers)
                {
                    owner._handlers.Remove(handler);
                }
            }
        }
    }
}
