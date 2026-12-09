using System.Globalization;
using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Rows in every table of schema atlas, printed before and after migrating (criterion 5). The migrations history is not counted.</summary>
public static class RowCounts
{
    public static async Task<IReadOnlyDictionary<string, long>> ReadAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        var tables = new List<string>();
        await using (var command = new NpgsqlCommand(
            "SELECT relname FROM pg_class WHERE relnamespace = to_regnamespace('atlas') AND relkind = 'r' AND relname <> 'ef_migrations_history' ORDER BY 1", connection))
        await using (var reader = await command.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
                tables.Add(reader.GetString(0));
        }

        var counts = new SortedDictionary<string, long>(StringComparer.Ordinal);
        foreach (var table in tables)
        {
            // The table name comes from the catalog, not from a user; quoted all the same.
            await using var command = new NpgsqlCommand(
                $"SELECT count(*) FROM atlas.\"{table.Replace("\"", "\"\"", StringComparison.Ordinal)}\"", connection);
            counts[table] = (long)(await command.ExecuteScalarAsync(ct))!;
        }
        return counts;
    }

    public static void Print(TextWriter output, IReadOnlyDictionary<string, long> before, IReadOnlyDictionary<string, long>? after)
    {
        var tables = before.Keys.Union(after?.Keys ?? []).Order(StringComparer.Ordinal);
        foreach (var table in tables)
        {
            var was = before.TryGetValue(table, out var b) ? b.ToString(CultureInfo.InvariantCulture) : "-";
            if (after is null)
            {
                output.WriteLine($"  {table,-24} {was,12}");
                continue;
            }
            var now = after.TryGetValue(table, out var a) ? a.ToString(CultureInfo.InvariantCulture) : "-";
            output.WriteLine($"  {table,-24} {was,12} {now,12}{(was == now ? "" : "  changed")}");
        }
    }
}
