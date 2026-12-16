using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>
/// An empty database on the same server, to see what the migrations create. It gets the structure of draft.name
/// without rows (the view atlas.name_lookup reads it) and is dropped when disposed. Made by <see cref="IScratchDatabases"/>.
/// </summary>
public sealed class ScratchDatabase : IAsyncDisposable
{
    private readonly string _server;

    internal ScratchDatabase(string server, string name)
    {
        _server = server;
        Name = name;
        ConnectionString = new NpgsqlConnectionStringBuilder(server) { Database = name }.ConnectionString;
    }

    /// <summary>Name of the scratch database.</summary>
    public string Name { get; }

    /// <summary>Connection string of the scratch database.</summary>
    public string ConnectionString { get; }

    /// <summary>Drops the scratch database.</summary>
    public async ValueTask DisposeAsync()
    {
        // Pooled connections keep the database busy; DROP ... WITH (FORCE) below also ends any that remain.
        NpgsqlConnection.ClearAllPools();
        await ExecuteAsync(_server, $"DROP DATABASE IF EXISTS {Name} WITH (FORCE)", CancellationToken.None);
    }

    // DDL takes no parameters. The database name is made by ScratchDatabases from a fixed prefix and a GUID; the columns are
    // quoted by the server (format %I).
    internal static async Task ExecuteAsync(string connectionString, string sql, CancellationToken ct)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(ct);
    }
}
