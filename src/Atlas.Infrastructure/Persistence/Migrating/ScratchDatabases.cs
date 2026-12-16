using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Creates <see cref="ScratchDatabase"/>s on the server of the target (TD-13).</summary>
public sealed class ScratchDatabases : IScratchDatabases
{
    // A fixed prefix: a scratch database left behind by a crash is easy to recognise and drop.
    private const string Prefix = "atlas_migrate_scratch_";

    /// <inheritdoc />
    public async Task<ScratchDatabase> CreateAsync(string targetConnectionString, CancellationToken ct)
    {
        string server = new NpgsqlConnectionStringBuilder(targetConnectionString) { Database = "postgres" }.ConnectionString;
        var scratch = new ScratchDatabase(server, Prefix + Guid.NewGuid().ToString("N")[..12]);
        // ICU ru-RU and template0: the same collation as the real database, so the sort order of names in the baseline is the same.
        await ScratchDatabase.ExecuteAsync(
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
        await ScratchDatabase.ExecuteAsync(scratch.ConnectionString, $"CREATE SCHEMA draft; CREATE TABLE draft.name ({columns});", ct);
        return scratch;
    }
}
