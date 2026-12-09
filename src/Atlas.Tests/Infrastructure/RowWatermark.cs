using Npgsql;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// Returns schema atlas to the state before a test: remembers the largest row number of every table,
/// then deletes every newer row, children first. Rows that were in the copy are never changed by tests.
/// This replaces a rolled-back transaction: the test talks to the service over HTTP, there is no shared
/// transaction (plan B001, "Tests"; backend standard, section 12).
/// </summary>
public sealed class RowWatermark
{
    /// <summary>Tables with an identity key, children before parents. route_step has no own number: it goes with its question.</summary>
    private static readonly string[] DeleteOrder =
    [
        "visit", "claim", "reconciliation", "description", "link", "question",
        "link_kind", "link_family", "name", "generation", "knowledge", "draft_load",
    ];

    private readonly Dictionary<string, long> _marks;

    private RowWatermark(Dictionary<string, long> marks) => _marks = marks;

    public static async Task<RowWatermark> TakeAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        await CheckEveryTableIsCoveredAsync(connection, ct);
        var marks = new Dictionary<string, long>(StringComparer.Ordinal);
        foreach (string table in DeleteOrder)
        {
            await using var command = new NpgsqlCommand($"select coalesce(max(id), 0) from atlas.{table}", connection);
            marks[table] = Convert.ToInt64(await command.ExecuteScalarAsync(ct), System.Globalization.CultureInfo.InvariantCulture);
        }
        return new RowWatermark(marks);
    }

    public async Task RestoreAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        await using NpgsqlTransaction transaction = await connection.BeginTransactionAsync(ct);
        await ExecuteAsync(connection, "delete from atlas.route_step where question_id > @mark", _marks["question"], ct);
        foreach (string table in DeleteOrder)
        {
            await ExecuteAsync(connection, $"delete from atlas.{table} where id > @mark", _marks[table], ct);
        }

        await transaction.CommitAsync(ct);
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql, long mark, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddWithValue("mark", mark);
        await command.ExecuteNonQueryAsync(ct);
    }

    /// <summary>A new table in schema atlas must be added to the order, or its rows would outlive the test.</summary>
    private static async Task CheckEveryTableIsCoveredAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "select tablename from pg_tables where schemaname = 'atlas' and tablename <> 'ef_migrations_history'", connection);
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync(ct);
        var known = DeleteOrder.Append("route_step").ToHashSet(StringComparer.Ordinal);
        while (await reader.ReadAsync(ct))
        {
            string table = reader.GetString(0);
            if (!known.Contains(table))
            {
                throw new InvalidOperationException($"atlas.{table} is not in RowWatermark.DeleteOrder");
            }
        }
    }
}
