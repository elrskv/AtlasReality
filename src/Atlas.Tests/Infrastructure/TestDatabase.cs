using Atlas.Infrastructure.Settings;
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
    /// <summary>First key of the advisory lock of a test run (the service uses 1 for visits).</summary>
    private const int RunLock = 2;

    /// <summary>The comment New-Copy.ps1 puts on every copy it makes; the working database has none.</summary>
    public const string CopyMark = "copy of atlas_seed made by New-Copy.ps1";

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
        if (await mark.ExecuteScalarAsync() as string != CopyMark)
        {
            throw new InvalidOperationException(
                $"{Name} is not marked as a copy made by src/tools/New-Copy.ps1. The tests refuse to run. It may be a renamed working " +
                    $"database: look at it by hand, do not drop it.");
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
