using System.Data.Common;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Infrastructure.Persistence;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;

namespace Atlas.Tests.Cards;

/// <summary>Reading the outcome of a commit whose confirmation was lost (plan B003, "CommitOutcome"), on the test copy.</summary>
public sealed class CommitOutcomeTests(TestDatabase database)
{
    private readonly ManualTimeProvider _clock = new();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_description_that_is_there_is_found_and_one_that_is_not_is_not()
    {
        await using ServiceProvider services = Services(new Faults());
        CommitOutcome outcome = Outcome(services);

        Assert.True(await outcome.DescriptionExistsAsync(await AnyDescriptionAsync(), Ct));
        Assert.False(await outcome.DescriptionExistsAsync(int.MaxValue, Ct));
    }

    [Fact]
    public async Task A_description_written_by_a_call_is_found_by_the_number_of_the_call()
    {
        await using ServiceProvider services = Services(new Faults());
        CommitOutcome outcome = Outcome(services);
        await using NpgsqlConnection connection = await database.OpenAsync(Ct);
        await using var command = new NpgsqlCommand("SELECT min(generation_id) FROM atlas.description", connection);
        int generation = (int)(await command.ExecuteScalarAsync(Ct))!;

        Assert.True(await outcome.DescriptionOfGenerationExistsAsync(generation, Ct));
        Assert.False(await outcome.DescriptionOfGenerationExistsAsync(int.MaxValue, Ct));
    }

    [Fact]
    public async Task A_fault_of_the_connection_is_waited_out_and_the_read_is_repeated_every_second()
    {
        var faults = new Faults(Lost("the connection was lost"), new IOException("the network is down"));
        await using ServiceProvider services = Services(faults);
        int id = await AnyDescriptionAsync();

        Task<bool> asked = Outcome(services).DescriptionExistsAsync(id, Ct);
        await WaitForTimerAsync(1);
        Assert.False(asked.IsCompleted);
        _clock.Advance(TimeSpan.FromSeconds(1));
        await WaitForTimerAsync(2);
        Assert.False(asked.IsCompleted);
        _clock.Advance(TimeSpan.FromSeconds(1));

        Assert.True(await asked);
        Assert.Equal(3, faults.Reads);
    }

    [Fact]
    public async Task A_failure_that_is_not_the_connection_ends_the_waiting_with_the_exception()
    {
        await using ServiceProvider services = Services(new Faults(new InvalidOperationException("not the connection")));

        await Assert.ThrowsAsync<InvalidOperationException>(() => Outcome(services).DescriptionExistsAsync(1, Ct));
    }

    [Fact]
    public async Task A_permanent_error_of_the_database_ends_the_waiting_with_the_exception()
    {
        var refused = new PostgresException("permission denied", "ERROR", "ERROR", PostgresErrorCodes.InsufficientPrivilege);
        var faults = new Faults(refused);
        await using ServiceProvider services = Services(faults);

        PostgresException thrown = await Assert.ThrowsAsync<PostgresException>(() => Outcome(services).DescriptionExistsAsync(1, Ct));

        Assert.Equal("42501", thrown.SqlState);
        Assert.Equal(1, faults.Reads);
    }

    [Theory]
    [InlineData("57P01")]
    [InlineData("57P03")]
    [InlineData("08006")]
    public async Task A_server_that_is_going_away_or_starting_is_waited_out(string sqlState)
    {
        var going = new PostgresException("the server is not there", "FATAL", "FATAL", sqlState);
        var faults = new Faults(going);
        await using ServiceProvider services = Services(faults);
        int id = await AnyDescriptionAsync();

        Task<bool> asked = Outcome(services).DescriptionExistsAsync(id, Ct);
        await WaitForTimerAsync(1);
        _clock.Advance(TimeSpan.FromSeconds(1));

        Assert.True(await asked);
        Assert.Equal(2, faults.Reads);
    }

    [Fact]
    public async Task A_service_that_stops_ends_the_waiting()
    {
        await using ServiceProvider services = Services(new Faults(Lost("down"), Lost("down")));
        using var stopping = CancellationTokenSource.CreateLinkedTokenSource(Ct);

        Task<bool> asked = Outcome(services).DescriptionExistsAsync(1, stopping.Token);
        await WaitForTimerAsync(1);
        await stopping.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => asked);
    }

    [Fact]
    public async Task A_generation_row_that_is_seen_is_written_without_asking_the_status()
    {
        var reader = new Statuses(CommitState.Aborted);
        await using ServiceProvider services = Services(new Faults(), reader);

        Assert.True(await Outcome(services).GenerationWrittenAsync(await AnyGenerationAsync(), 5, Ct));
        Assert.Equal(0, reader.Calls);
    }

    [Theory]
    [InlineData(CommitState.Aborted)]
    [InlineData(CommitState.Unknown)]
    public async Task A_transaction_that_aborted_or_is_unknown_means_not_written(CommitState state)
    {
        var reader = new Statuses(state);
        await using ServiceProvider services = Services(new Faults(), reader);

        Assert.False(await Outcome(services).GenerationWrittenAsync(int.MaxValue, 5, Ct));
        Assert.Equal(1, reader.Calls);
    }

    [Fact]
    public async Task No_transaction_number_means_not_written_and_nothing_is_read()
    {
        var reader = new Statuses(CommitState.Committed);
        await using ServiceProvider services = Services(new Faults(), reader);

        Assert.False(await Outcome(services).GenerationWrittenAsync(int.MaxValue, null, Ct));
        Assert.Equal(0, reader.Calls);
    }

    [Fact]
    public async Task A_transaction_in_progress_is_waited_for_every_second_until_the_row_appears()
    {
        var reader = new Statuses(CommitState.InProgress);
        await using ServiceProvider services = Services(new Faults(), reader);

        // The row of a number that is not there stays unseen while the transaction is in progress.
        Task<bool> asked = Outcome(services).GenerationWrittenAsync(int.MaxValue, 5, Ct);
        await WaitForTimerAsync(1);
        Assert.False(asked.IsCompleted);
        _clock.Advance(TimeSpan.FromSeconds(1));
        await WaitForTimerAsync(2);
        Assert.False(asked.IsCompleted);
        reader.Set(CommitState.Aborted);
        _clock.Advance(TimeSpan.FromSeconds(1));

        Assert.False(await asked);
        Assert.Equal(3, reader.Calls);
    }

    [Fact]
    public async Task A_committed_transaction_without_the_row_is_read_three_times_then_not_written()
    {
        var reader = new Statuses(CommitState.Committed);
        await using ServiceProvider services = Services(new Faults(), reader);

        Task<bool> asked = Outcome(services).GenerationWrittenAsync(int.MaxValue, 5, Ct);
        for (int pause = 1; pause < QuestionDeadline.CommittedUnseenReads; pause++)
        {
            await WaitForTimerAsync(pause);
            Assert.False(asked.IsCompleted);
            _clock.Advance(TimeSpan.FromSeconds(1));
        }

        Assert.False(await asked);
        Assert.Equal(QuestionDeadline.CommittedUnseenReads, reader.Calls);
    }

    [Fact]
    public async Task A_service_that_stops_ends_the_waiting_for_a_transaction_in_progress()
    {
        await using ServiceProvider services = Services(new Faults(), new Statuses(CommitState.InProgress));
        using var stopping = CancellationTokenSource.CreateLinkedTokenSource(Ct);

        Task<bool> asked = Outcome(services).GenerationWrittenAsync(int.MaxValue, 5, stopping.Token);
        await WaitForTimerAsync(1);
        await stopping.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => asked);
    }

    // A lost connection as the driver reports it: its own exception around the fault of the network.
    private static NpgsqlException Lost(string message) => new(message, new IOException(message));

    private CommitOutcome Outcome(ServiceProvider services) =>
        new CommitOutcome(services.GetRequiredService<IServiceScopeFactory>(), _clock, NullLogger<CommitOutcome>.Instance);

    // The database the service reads is the copy; a hook of the test makes the first reads fail the way a lost connection does.
    private ServiceProvider Services(Faults faults, ISubmissionReader? statuses = null)
    {
        var services = new ServiceCollection();
        services.AddDbContext<AtlasDbContext>(o => o.UseAtlas(database.ConnectionString).AddInterceptors(faults));
        services.AddScoped<IAtlasDb>(sp => sp.GetRequiredService<AtlasDbContext>());
        if (statuses is not null)
        {
            services.AddScoped(_ => statuses);
        }

        return services.BuildServiceProvider();
    }

    private async Task<int> AnyGenerationAsync()
    {
        await using NpgsqlConnection connection = await database.OpenAsync(Ct);
        await using var command = new NpgsqlCommand("SELECT min(id) FROM atlas.generation", connection);
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }

    private async Task<int> AnyDescriptionAsync()
    {
        await using NpgsqlConnection connection = await database.OpenAsync(Ct);
        await using var command = new NpgsqlCommand("SELECT min(id) FROM atlas.description", connection);
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }

    // The wait of the outcome makes one timer on the clock of the test each time it waits.
    private async Task WaitForTimerAsync(int created)
    {
        for (int i = 0; i < 500 && _clock.CreatedTimers < created; i++)
        {
            await Task.Delay(10, Ct);
        }

        Assert.True(_clock.CreatedTimers >= created, "the outcome did not wait");
    }

    // The status of the transaction as the server tells it: the last one given is repeated; no question is ever found.
    private sealed class Statuses(CommitState first) : ISubmissionReader
    {
        private int _calls;
        private CommitState _state = first;

        public int Calls => Volatile.Read(ref _calls);

        public void Set(CommitState state) => _state = state;

        public Task<SubmittedQuestion?> FindAsync(Guid id, CancellationToken ct) => Task.FromResult<SubmittedQuestion?>(null);

        public Task<CommitState> StatusAsync(long transactionId, CancellationToken ct)
        {
            Interlocked.Increment(ref _calls);
            return Task.FromResult(_state);
        }
    }

    private sealed class Faults(params Exception[] failures) : DbCommandInterceptor
    {
        private int _reads;

        public int Reads => Volatile.Read(ref _reads);

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command,
            CommandEventData eventData,
            InterceptionResult<DbDataReader> result,
            CancellationToken cancellationToken = default)
        {
            int read = Interlocked.Increment(ref _reads);
            return read <= failures.Length ? throw failures[read - 1] : ValueTask.FromResult(result);
        }
    }
}
