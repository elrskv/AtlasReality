using System.Globalization;
using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>
/// Rows in every table of schema atlas, printed before and after migrating (criterion 5). The migrations history is not counted.
/// </summary>
public static class RowCounts
{
    /// <summary>Counts the rows of every table of schema atlas except the history.</summary>
    /// <param name="connection">An open connection to the database.</param>
    /// <param name="ct">Cancels the counting.</param>
    public static async Task<IReadOnlyDictionary<string, long>> ReadAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        var tables = new List<string>();
        await using (var command = new NpgsqlCommand(
            "SELECT relname FROM pg_class WHERE relnamespace = to_regnamespace('atlas') AND relkind = 'r' AND relname <> " +
                "'ef_migrations_history' ORDER BY 1", connection))
        await using (NpgsqlDataReader reader = await command.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                tables.Add(reader.GetString(0));
            }
        }

        var counts = new SortedDictionary<string, long>(StringComparer.Ordinal);
        foreach (string table in tables)
        {
            // The table name comes from the catalog, not from a user; quoted all the same.
            await using var command = new NpgsqlCommand(
                $"SELECT count(*) FROM atlas.\"{table.Replace("\"", "\"\"", StringComparison.Ordinal)}\"", connection);
            counts[table] = (long)(await command.ExecuteScalarAsync(ct))!;
        }
        return counts;
    }

    /// <summary>Writes the counts, with the change when <paramref name="after"/> is given.</summary>
    /// <param name="output">Where the lines go.</param>
    /// <param name="before">Counts before.</param>
    /// <param name="after">Counts after; null prints only the first.</param>
    public static void Print(TextWriter output, IReadOnlyDictionary<string, long> before, IReadOnlyDictionary<string, long>? after)
    {
        IOrderedEnumerable<string> tables = before.Keys.Union(after?.Keys ?? []).Order(StringComparer.Ordinal);
        foreach (string table in tables)
        {
            string was = before.TryGetValue(table, out long b) ? b.ToString(CultureInfo.InvariantCulture) : "-";
            if (after is null)
            {
                output.WriteLine($"  {table,-24} {was,12}");
                continue;
            }
            string now = after.TryGetValue(table, out long a) ? a.ToString(CultureInfo.InvariantCulture) : "-";
            output.WriteLine($"  {table,-24} {was,12} {now,12}{(was == now ? "" : "  changed")}");
        }
    }
}
