using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>
/// <c>Atlas.Api migrate --database &lt;name&gt;</c>: a mode of the service, not a start-up step (plan B001).
/// Prints the rows before, what it is going to do, adopts a schema made before migrations, applies the rest and prints
/// the rows after. <c>--compare</c> only compares the named database with what the migrations create (criterion 7).
/// </summary>
internal sealed class MigrateCommand(
    AtlasDbContext context, IRowCounts rowCounts, ISchemaCatalog catalog, IExpectedSchema expectedSchema) : IMigrateCommand
{
    // Connection option for every statement of this command: a migration that cannot get its lock in 5 s fails instead of waiting
    // behind a long query and blocking the service (spec B001, clarification 14; plan B001).
    internal const string LockTimeout = "-c lock_timeout=5s";

    /// <inheritdoc />
    public async Task<int> RunAsync(MigrateArguments arguments, TextWriter output, CancellationToken ct)
    {
        NpgsqlConnectionStringBuilder target = UseTarget(arguments, output);
        await using var connection = new NpgsqlConnection(target.ConnectionString);
        await connection.OpenAsync(ct);
        // Counts before any change, so the report shows that the migration did not lose a row of the author's layer.
        IReadOnlyDictionary<string, long> before = await rowCounts.ReadAsync(connection, ct);

        if (arguments.Compare)
        {
            return await CompareAsync(connection, target.ConnectionString, output, ct);
        }

        output.WriteLine("Rows before:");
        RowCounts.Print(output, before, null);

        // The first migration is the baseline: it is the one a schema made before migrations is adopted as.
        var migrations = context.GetService<IMigrationsAssembly>().Migrations.Keys.Order(StringComparer.Ordinal).ToList();
        if (await NeedsAdoptionAsync(connection, ct)
            && !await AdoptAsync(connection, target.ConnectionString, migrations[0], output, ct))
        {
            return 1;
        }

        await ApplyPendingAsync(migrations, output, ct);
        output.WriteLine("Rows before and after:");
        RowCounts.Print(output, before, await rowCounts.ReadAsync(connection, ct));
        return 0;
    }

    // Points the context at the database of the command line, with the lock timeout, and says which one it is.
    private NpgsqlConnectionStringBuilder UseTarget(MigrateArguments arguments, TextWriter output)
    {
        var target = new NpgsqlConnectionStringBuilder(context.Database.GetConnectionString()) { Options = LockTimeout };
        // The setting names one database and the command line another: stop before touching either (the author's layer is never migrated by
        // mistake).
        if (target.Database != arguments.Database)
        {
            throw new InvalidOperationException($"the context points to {target.Database}, not to {arguments.Database}");
        }

        context.Database.SetConnectionString(target.ConnectionString);
        output.WriteLine($"Database {target.Database} at {target.Host}:{target.Port}");
        return target;
    }

    private async Task ApplyPendingAsync(IReadOnlyList<string> migrations, TextWriter output, CancellationToken ct)
    {
        var applied = (await context.Database.GetAppliedMigrationsAsync(ct)).ToList();
        var pending = migrations.Except(applied, StringComparer.Ordinal).ToList();
        if (pending.Count == 0)
        {
            output.WriteLine("No migrations to apply.");
            return;
        }

        output.WriteLine($"Applying {string.Join(", ", pending)}:");
        // The script is printed before it runs, so the log shows exactly what was executed.
        output.WriteLine(context.GetService<IMigrator>().GenerateScript(
            fromMigration: applied.Count == 0 ? Migration.InitialDatabase : applied[^1]));
        await context.Database.MigrateAsync(ct);
    }

    /// <summary>Schema atlas exists, but no migration was ever recorded: it was made by schema.sql before the product.</summary>
    private static async Task<bool> NeedsAdoptionAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        // Raw SQL on the catalog: EF Core cannot say whether a table exists before its history table does.
        await using var command = new NpgsqlCommand("""
            SELECT to_regclass('atlas.knowledge') IS NOT NULL AND to_regclass('atlas.ef_migrations_history') IS NULL
            """, connection);
        return (bool)(await command.ExecuteScalarAsync(ct))!;
    }

    /// <summary>
    /// One transaction: rename to the standard, compare with the baseline, record it - or roll back and list the differences.
    /// </summary>
    private async Task<bool> AdoptAsync(
        NpgsqlConnection connection,
        string connectionString,
        string baseline,
        TextWriter output,
        CancellationToken ct)
    {
        output.WriteLine($"Schema atlas has no migrations history: adopting it as {baseline}.");
        IReadOnlyList<CatalogItem> expected = await expectedSchema.ReadAsync(connectionString, baseline, ct);

        // Transaction: the renames are undone together if the schema turns out different from the baseline (nothing changes then).
        await using NpgsqlTransaction transaction = await connection.BeginTransactionAsync(ct);
        IReadOnlyList<string> renames = SchemaAdoption.Renames(await catalog.ReadAsync(connection, transaction, ct), expected);
        output.WriteLine($"Renames to the database standard ({renames.Count}):");
        foreach (string rename in renames)
        {
            output.WriteLine("  " + rename);
            await ExecuteAsync(connection, transaction, rename, ct);
        }

        IReadOnlyList<string> differences = SchemaCatalog.Differences(await catalog.ReadAsync(connection, transaction, ct), expected);
        if (differences.Count > 0)
        {
            await transaction.RollbackAsync(ct);
            output.WriteLine($"The schema differs from {baseline}; nothing was changed. Differences ({differences.Count}):");
            foreach (string line in differences)
            {
                output.WriteLine(line);
            }

            return false;
        }

        // The baseline is recorded without running it: the schema is already there and, as just checked, equal to it.
        IHistoryRepository history = context.GetService<IHistoryRepository>();
        await ExecuteAsync(connection, transaction, history.GetCreateIfNotExistsScript(), ct);
        await ExecuteAsync(connection, transaction, history.GetInsertScript(new HistoryRow(baseline, ProductInfo.GetVersion())), ct);
        await transaction.CommitAsync(ct);
        output.WriteLine($"Adopted: the schema matches {baseline}, recorded in atlas.ef_migrations_history.");
        return true;
    }

    /// <summary>Compares the database with what the migrations create and reports; changes nothing.</summary>
    private async Task<int> CompareAsync(
        NpgsqlConnection connection, string connectionString, TextWriter output, CancellationToken ct)
    {
        // The connection string with the password: an open connection forgets it (Persist Security Info)
        IReadOnlyList<CatalogItem> expected = await expectedSchema.ReadAsync(connectionString, null, ct);
        IReadOnlyList<string> differences = SchemaCatalog.Differences(await catalog.ReadAsync(connection, null, ct), expected);
        IEnumerable<string> applied = await context.Database.GetAppliedMigrationsAsync(ct);
        output.WriteLine($"Applied here: {string.Join(", ", applied)}");
        output.WriteLine(differences.Count == 0 ? "No differences." : $"Differences ({differences.Count}):");
        foreach (string line in differences)
        {
            output.WriteLine(line);
        }

        return differences.Count == 0 ? 0 : 1;
    }

    // Statements made by EF Core or by SchemaAdoption from catalog names; no user input.
    [System.Diagnostics.CodeAnalysis.SuppressMessage(
        "Performance", "CA1822:Mark members as static", Justification = "I/O is an instance method of the service (TD-13).")]
    private async Task ExecuteAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, string sql, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection, transaction);
        await command.ExecuteNonQueryAsync(ct);
    }
}
