using Npgsql;
using Xunit.Sdk;
using Xunit.v3;

namespace Atlas.Service.Tests.Infrastructure;

/// <summary>
/// The database of the test run, one per assembly. Refuses the working database before connecting
/// and names the database in the output of <c>dotnet test</c> (spec B001, criteria 2 and 3).
/// </summary>
public sealed class TestDatabase
{
    public TestDatabase(IMessageSink diagnostics)
    {
        var db = TestSettings.Db(TestSettings.Build());
        WorkingDatabaseGuard.Check(db.Database);
        Name = db.Database;
        ConnectionString = db.ConnectionString(TestSettings.ServiceContentRoot);
        var line = $"Tests run on database {Name} at {db.Host}:{db.Port}";
        diagnostics.OnMessage(new DiagnosticMessage(line));
        // dotnet test (Microsoft.Testing.Platform) shows the console, not xUnit diagnostic messages
        Console.WriteLine(line);
    }

    public string Name { get; }

    public string ConnectionString { get; }

    public async Task<NpgsqlConnection> OpenAsync(CancellationToken ct)
    {
        var connection = new NpgsqlConnection(ConnectionString);
        await connection.OpenAsync(ct);
        return connection;
    }
}
