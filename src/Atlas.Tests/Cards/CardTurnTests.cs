using System.Data.Common;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Infrastructure.Persistence;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Atlas.Tests.Cards;

/// <summary>The limit, the merge and the lock around the write of a card (plan B003, "CardTurn"), on the test copy.</summary>
public sealed class CardTurnTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    private readonly ManualTimeProvider _clock = new();

    [Fact]
    public async Task An_unknown_number_is_not_found_and_takes_no_lock()
    {
        using CardBoard board = new(_clock);
        await using AtlasDbContext db = Db();

        await Assert.ThrowsAsync<NotFoundException>(
            () => Turn(db, board).RunAsync(int.MaxValue, (_, _) => Task.FromResult(0), Ct));

        Assert.False(board.Read(int.MaxValue).Writing);
    }

    [Fact]
    public async Task A_limit_that_runs_out_at_the_first_read_of_the_database_is_a_timeout()
    {
        using CardBoard board = new(_clock);
        await using AtlasDbContext db = Db(new FirstRead(() => _clock.Advance(TimeSpan.FromSeconds(190))));
        int star = await IdOfAsync("Свет");
        bool ran = false;

        await Assert.ThrowsAsync<AiTimeoutException>(() => Turn(db, board).RunAsync(star, (_, _) =>
        {
            ran = true;
            return Task.FromResult(0);
        }, Ct));

        Assert.False(ran);
        await using CardHold free = await board.EnterWritingAsync(star, visible: true, Ct);
    }

    [Fact]
    public async Task The_body_gets_the_knowledge_after_the_merges_and_the_lock_is_theirs_and_is_let_go_after()
    {
        (int merged, int target) = await MergedPairAsync();
        using CardBoard board = new(_clock);
        await using AtlasDbContext db = Db();
        int? got = null;
        bool writing = false;

        int result = await Turn(db, board).RunAsync(merged, (id, _) =>
        {
            got = id;
            writing = board.Read(target).Writing;
            return Task.FromResult(id);
        }, Ct);

        Assert.Equal(target, got);
        Assert.Equal(target, result);
        Assert.True(writing);
        Assert.False(board.Read(target).Writing);
    }

    [Fact]
    public async Task A_second_write_of_the_same_knowledge_is_refused_while_the_body_runs()
    {
        using CardBoard board = new(_clock);
        await using AtlasDbContext db = Db();
        int star = await IdOfAsync("Свет");
        var inside = new TaskCompletionSource();
        var leave = new TaskCompletionSource();

        Task<int> first = Turn(db, board).RunAsync(star, async (_, _) =>
        {
            inside.SetResult();
            await leave.Task;
            return 1;
        }, Ct);
        await inside.Task;

        await using AtlasDbContext other = Db();
        await Assert.ThrowsAsync<CardInProgressException>(() => Turn(other, board).RunAsync(star, (_, _) => Task.FromResult(2), Ct));
        leave.SetResult();
        Assert.Equal(1, await first);
    }

    [Fact]
    public async Task The_lock_is_let_go_when_the_body_fails()
    {
        using CardBoard board = new(_clock);
        await using AtlasDbContext db = Db();
        int star = await IdOfAsync("Свет");

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => Turn(db, board).RunAsync<int>(star, (_, _) => throw new InvalidOperationException("the body failed"), Ct));

        Assert.False(board.Read(star).Writing);
        await using CardHold free = await board.EnterWritingAsync(star, visible: true, Ct);
    }

    [Fact]
    public async Task A_trial_write_holds_the_lock_but_is_not_seen()
    {
        using CardBoard board = new(_clock);
        await using AtlasDbContext db = Db();
        int star = await IdOfAsync("Свет");
        bool writing = true;
        bool refused = false;

        await Turn(db, board, dry: true).RunAsync(star, async (_, _) =>
        {
            writing = board.Read(star).Writing;
            refused = await Refused(board, star);
            return 0;
        }, Ct);

        Assert.False(writing);
        Assert.True(refused);
    }

    [Fact]
    public async Task A_limit_that_runs_out_in_the_body_is_a_timeout_and_a_stop_of_the_service_is_a_cancellation()
    {
        using CardBoard board = new(_clock);
        await using AtlasDbContext db = Db();
        int star = await IdOfAsync("Свет");

        Task<int> slow = Turn(db, board).RunAsync(star, async (_, token) =>
        {
            await Task.Delay(Timeout.Infinite, token);
            return 0;
        }, Ct);
        await WaitForTimerAsync();
        _clock.Advance(TimeSpan.FromSeconds(190));
        await Assert.ThrowsAsync<AiTimeoutException>(() => slow);

        using var stopping = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        Task<int> stopped = Turn(db, board).RunAsync(star, async (_, token) =>
        {
            await Task.Delay(Timeout.Infinite, token);
            return 0;
        }, stopping.Token);
        await WaitForTimerAsync();
        await stopping.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => stopped);
        Assert.False(board.Read(star).Writing);
    }

    private CardTurn Turn(AtlasDbContext db, CardBoard board, bool dry = false) => new(db, board, new WriteMode { IsDry = dry }, _clock);

    private static async Task<bool> Refused(CardBoard board, int star)
    {
        try
        {
            await using CardHold hold = await board.EnterWritingAsync(star, visible: true, CancellationToken.None);
            return false;
        }
        catch (CardInProgressException)
        {
            return true;
        }
    }

    // The limit and the delay of the body both make timers on the clock of the test: wait until they stand.
    private async Task WaitForTimerAsync()
    {
        int before = _clock.CreatedTimers;
        for (int i = 0; i < 500 && _clock.PendingTimers < 2; i++)
        {
            await Task.Delay(10, Ct);
        }

        Assert.True(_clock.PendingTimers >= 1, $"no timer stands (made {_clock.CreatedTimers - before} new)");
    }

    private static AtlasDbContext Db(params IInterceptor[] interceptors)
    {
        DbContextOptionsBuilder<AtlasDbContext> options = new();
        options.UseAtlas(TestSettings.Db(TestSettings.Build()).ConnectionString(TestSettings.ServiceContentRoot));
        options.AddInterceptors(interceptors);
        return new AtlasDbContext(options.Options);
    }

    /// <summary>Two knowledge rows of the test copy, the first merged into the second; the clean-up removes them.</summary>
    private async Task<(int Merged, int Target)> MergedPairAsync()
    {
        int target = await ScalarAsync<int>("INSERT INTO atlas.knowledge (title, origin) VALUES ('Цель CardTurn', 'ai') RETURNING id");
        int merged = await ScalarAsync<int>(
            $"INSERT INTO atlas.knowledge (title, origin, merged_into_id) VALUES ('Слитое CardTurn', 'ai', {target}) RETURNING id");
        return (merged, target);
    }

    private sealed class FirstRead(Action onFirst) : DbCommandInterceptor
    {
        private int _seen;

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command,
            CommandEventData eventData,
            InterceptionResult<DbDataReader> result,
            CancellationToken cancellationToken = default)
        {
            if (Interlocked.Exchange(ref _seen, 1) == 0)
            {
                onFirst();
            }

            return ValueTask.FromResult(result);
        }
    }
}
