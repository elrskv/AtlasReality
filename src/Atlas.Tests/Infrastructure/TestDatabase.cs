using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Persistence.Migrating;
using Atlas.Infrastructure.Settings;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Xunit.Sdk;
using Xunit.v3;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The database of the test run, one per assembly. Refuses the working database before connecting
/// and names the database in the output of <c>dotnet test</c> (spec B001, criteria 2 and 3). Holds a lock on the
/// database for the whole run: a second run at the same time (another session, an agent) would delete the rows of this
/// one with its clean-up, so it stops at once instead.
/// </summary>
public sealed class TestDatabase : IAsyncLifetime
{
    /// <summary>First key of the advisory lock of a test run (the service uses 3 and 4; 1 is free since visits are one insert).</summary>
    private const int RunLock = 2;

    private NpgsqlConnection? _lock;

    public TestDatabase(IMessageSink diagnostics)
    {
        DbOptions db = TestSettings.Db(TestSettings.Build());
        WorkingDatabaseGuard.Check(db.Database);
        Name = db.Database;
        ConnectionString = db.ConnectionString(TestSettings.ServiceContentRoot);
        string line = $"Tests run on database {Name} at {db.Host}:{db.Port}";
        diagnostics.OnMessage(new DiagnosticMessage(line));
        // dotnet test (Microsoft.Testing.Platform) shows the console, not xUnit diagnostic messages
        Console.WriteLine(line);
    }

    public string Name { get; }

    public async ValueTask InitializeAsync()
    {
        // Not from the pool: a session lock on a pooled connection would outlive the run.
        _lock = new NpgsqlConnection(new NpgsqlConnectionStringBuilder(ConnectionString) { Pooling = false }.ConnectionString);
        await _lock.OpenAsync();
        await using var command = new NpgsqlCommand($"SELECT pg_try_advisory_lock({RunLock}, 0)", _lock);
        if (await command.ExecuteScalarAsync() is not true)
        {
            throw new InvalidOperationException($"Another test run is going on {Name}: wait for it to end.");
        }
        // The name alone is not proof: a working database renamed to atlas_test would pass it.
        await using var mark = new NpgsqlCommand(
            "SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = current_database()", _lock);
        WorkingDatabaseGuard.CheckMark(await mark.ExecuteScalarAsync() as string);
        await MigrateCopyAsync();
    }

    /// <summary>
    /// The connection string of a migration: a migration that cannot get its lock in 5 s fails instead of waiting behind another
    /// session, as the <c>migrate</c> mode of the product does (spec B001, clarification 14; <c>MigrateCommand</c> has the same option).
    /// </summary>
    /// <param name="connectionString">The ordinary connection string.</param>
    internal static string WithLockTimeout(string connectionString)
        => new NpgsqlConnectionStringBuilder(connectionString) { Options = MigrateCommand.LockTimeout }.ConnectionString;

    /// <summary>
    /// Brings the copy to the migrations of the product (the guard and the mark above passed: this is atlas_test, a copy). A new
    /// migration reaches the copy with the first test run after it; the working database is never migrated here.
    /// </summary>
    private async Task MigrateCopyAsync()
    {
        var options = new DbContextOptionsBuilder<AtlasDbContext>();
        options.UseAtlas(WithLockTimeout(ConnectionString));
        await using var context = new AtlasDbContext(options.Options);
        string[] pending = [.. await context.Database.GetPendingMigrationsAsync()];
        await context.Database.MigrateAsync();
        if (pending.Length > 0)
        {
            // Shared by every working tree: a draft migration of one session changes the copy under the others.
            Console.WriteLine($"Applied migrations to {Name}: {string.Join(", ", pending)}");
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (_lock is not null)
        {
            await _lock.DisposeAsync();
        }
    }

    public string ConnectionString { get; }

    public async Task<NpgsqlConnection> OpenAsync(CancellationToken ct)
    {
        var connection = new NpgsqlConnection(ConnectionString);
        await connection.OpenAsync(ct);
        return connection;
    }
}
