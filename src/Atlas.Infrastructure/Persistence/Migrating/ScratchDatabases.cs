using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Creates and drops <see cref="ScratchDatabase"/>s on the server of the target (TD-13).</summary>
internal sealed class ScratchDatabases : IScratchDatabases
{
    // A fixed prefix: a scratch database left behind by a crash is easy to recognise and drop.
    private const string Prefix = "atlas_migrate_scratch_";

    /// <inheritdoc />
    public async Task<ScratchDatabase> CreateAsync(string targetConnectionString, CancellationToken ct)
    {
        string server = new NpgsqlConnectionStringBuilder(targetConnectionString) { Database = "postgres" }.ConnectionString;
        string name = Prefix + Guid.NewGuid().ToString("N")[..12];
        string connectionString = new NpgsqlConnectionStringBuilder(server) { Database = name }.ConnectionString;
        var scratch = new ScratchDatabase(name, connectionString, () => DropAsync(server, name));
        // ICU ru-RU and template0: the same collation as the real database, so the sort order of names in the baseline is the same.
        await ExecuteAsync(
            server, $"CREATE DATABASE {name} TEMPLATE template0 LOCALE_PROVIDER icu ICU_LOCALE 'ru-RU' LOCALE 'C'", ct);
        try
        {
            await CopyDraftNameAsync(targetConnectionString, scratch, ct);
        }
        catch
        {
            // The database exists now: a failure or a cancellation in the rest of the setup must not leave it behind.
            await scratch.DisposeAsync();
            throw;
        }

        return scratch;
    }

    private async Task CopyDraftNameAsync(string targetConnectionString, ScratchDatabase scratch, CancellationToken ct)
    {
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
    }

    private Task DropAsync(string server, string name)
    {
        // Pooled connections keep the database busy; DROP ... WITH (FORCE) below also ends any that remain. Never cancelled: a
        // cancelled command must still clean up after itself.
        NpgsqlConnection.ClearAllPools();
        return ExecuteAsync(server, $"DROP DATABASE IF EXISTS {name} WITH (FORCE)", CancellationToken.None);
    }

    // DDL takes no parameters. The database name is made here from a fixed prefix and a GUID; the columns are
    // quoted by the server (format %I).
    [System.Diagnostics.CodeAnalysis.SuppressMessage(
        "Performance", "CA1822:Mark members as static", Justification = "I/O is an instance method of the service (TD-13).")]
    private async Task ExecuteAsync(string connectionString, string sql, CancellationToken ct)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(ct);
    }
}
