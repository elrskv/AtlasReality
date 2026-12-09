using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>
/// An empty database on the same server, to see what the migrations create. It gets the structure of draft.name
/// without rows (the view atlas.name_lookup reads it) and is dropped when disposed.
/// </summary>
public sealed class ScratchDatabase : IAsyncDisposable
{
    // A fixed prefix: a scratch database left behind by a crash is easy to recognise and drop.
    private const string Prefix = "atlas_migrate_scratch_";
    private readonly string _server;

    private ScratchDatabase(string server, string name)
    {
        _server = server;
        Name = name;
        ConnectionString = new NpgsqlConnectionStringBuilder(server) { Database = name }.ConnectionString;
    }

    /// <summary>Name of the scratch database.</summary>
    public string Name { get; }

    /// <summary>Connection string of the scratch database.</summary>
    public string ConnectionString { get; }

    /// <summary>Creates the scratch database on the server of the target.</summary>
    /// <param name="targetConnectionString">The database being compared; its server and the shape of <c>draft.name</c> are used.</param>
    /// <param name="ct">Cancels the creation.</param>
    public static async Task<ScratchDatabase> CreateAsync(string targetConnectionString, CancellationToken ct)
    {
        string server = new NpgsqlConnectionStringBuilder(targetConnectionString) { Database = "postgres" }.ConnectionString;
        var scratch = new ScratchDatabase(server, Prefix + Guid.NewGuid().ToString("N")[..12]);
        // ICU ru-RU and template0: the same collation as the real database, so the sort order of names in the baseline is the same.
        await ExecuteAsync(
            server, $"CREATE DATABASE {scratch.Name} TEMPLATE template0 LOCALE_PROVIDER icu ICU_LOCALE 'ru-RU' LOCALE 'C'", ct);

        // The view atlas.name_lookup reads draft.name, so it must exist (empty) for the baseline to run; its columns are copied from the
        // target.
        string columns;
        await using (var target = new NpgsqlConnection(targetConnectionString))
        {
            await target.OpenAsync(ct);
            await using var command = new NpgsqlCommand("""
                SELECT string_agg(format('%I %s', attname, format_type(atttypid, atttypmod)), ', ' ORDER BY attnum)
                FROM pg_attribute WHERE attrelid = 'draft.name'::regclass AND attnum > 0 AND NOT attisdropped
                """, target);
            columns = (string)(await command.ExecuteScalarAsync(ct))!;
        }
        await ExecuteAsync(scratch.ConnectionString, $"CREATE SCHEMA draft; CREATE TABLE draft.name ({columns});", ct);
        return scratch;
    }

    /// <summary>Drops the scratch database.</summary>
    public async ValueTask DisposeAsync()
    {
        // Pooled connections keep the database busy; DROP ... WITH (FORCE) below also ends any that remain.
        NpgsqlConnection.ClearAllPools();
        await ExecuteAsync(_server, $"DROP DATABASE IF EXISTS {Name} WITH (FORCE)", CancellationToken.None);
    }

    // DDL takes no parameters. The database name is made here from a fixed prefix and a GUID; the columns are
    // quoted by the server (format %I).
    private static async Task ExecuteAsync(string connectionString, string sql, CancellationToken ct)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(ct);
    }
}
