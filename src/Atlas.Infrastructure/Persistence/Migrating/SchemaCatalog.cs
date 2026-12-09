using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>
/// Schema atlas read from the catalog, to compare two databases (criterion 7). Not-null constraints are compared
/// through the columns, not by name: PostgreSQL names them itself. The migrations history is not part of the schema.
/// </summary>
public static class SchemaCatalog
{
    // Raw SQL on the system catalog: EF Core does not model it. One row per object: kind, table, name, definition.
    // Indexes behind a constraint are left out (the constraint carries them); index names are cut from the definition
    // so that two names for one index compare equal in Key.
    private const string Sql = """
        WITH t AS (
            SELECT c.oid, c.relname, c.relkind FROM pg_class c
            WHERE c.relnamespace = 'atlas'::regnamespace AND c.relkind IN ('r', 'v')
              AND c.relname <> 'ef_migrations_history')
        SELECT 'table', relname, relname, coalesce(obj_description(oid, 'pg_class'), '') FROM t WHERE relkind = 'r'
        UNION ALL
        SELECT 'view', relname, relname, pg_get_viewdef(oid) || coalesce(' comment ' || obj_description(oid, 'pg_class'), '')
        FROM t WHERE relkind = 'v'
        UNION ALL
        SELECT 'column', t.relname, a.attname, concat_ws(' | ',
                   format_type(a.atttypid, a.atttypmod),
                   CASE WHEN a.attnotnull THEN 'not null' ELSE 'null' END,
                   'default ' || pg_get_expr(d.adbin, d.adrelid),
                   'identity ' || nullif(a.attidentity::text, ''),
                   'generated ' || nullif(a.attgenerated::text, ''),
                   'comment ' || col_description(t.oid, a.attnum))
        FROM t
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
        LEFT JOIN pg_attrdef d ON d.adrelid = t.oid AND d.adnum = a.attnum
        WHERE t.relkind = 'r'
        UNION ALL
        SELECT 'constraint', t.relname, c.conname, c.contype::text || ' ' || pg_get_constraintdef(c.oid)
        FROM pg_constraint c JOIN t ON t.oid = c.conrelid
        WHERE c.contype <> 'n'
        UNION ALL
        SELECT 'index', t.relname, i.relname, regexp_replace(pg_get_indexdef(i.oid), 'INDEX \S+ ON', 'INDEX ON')
        FROM pg_index x JOIN t ON t.oid = x.indrelid JOIN pg_class i ON i.oid = x.indexrelid
        WHERE NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = x.indexrelid AND c.conrelid = x.indrelid)
        UNION ALL
        SELECT 'function', '', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', pg_get_functiondef(p.oid)
        FROM pg_proc p WHERE p.pronamespace = 'atlas'::regnamespace
        ORDER BY 1, 2, 3
        """;

    /// <summary>Reads the catalog of schema atlas.</summary>
    /// <param name="connection">An open connection.</param>
    /// <param name="transaction">The transaction to read in, or null.</param>
    /// <param name="ct">Cancels the read.</param>
    public static async Task<IReadOnlyList<CatalogItem>> ReadAsync(
        NpgsqlConnection connection, NpgsqlTransaction? transaction, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(Sql, connection, transaction);
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync(ct);
        var items = new List<CatalogItem>();
        while (await reader.ReadAsync(ct))
        {
            items.Add(new CatalogItem(reader.GetString(0), reader.GetString(1), reader.GetString(2), reader.GetString(3)));
        }

        return items;
    }

    /// <summary>Lines of what is only in one of the two, by name and definition. Empty - the schemas are the same.</summary>
    /// <param name="actual">The database being checked.</param>
    /// <param name="expected">What the migrations create.</param>
    public static IReadOnlyList<string> Differences(IReadOnlyList<CatalogItem> actual, IReadOnlyList<CatalogItem> expected)
    {
        var actualSet = actual.Select(i => i.ToString()).ToHashSet(StringComparer.Ordinal);
        var expectedSet = expected.Select(i => i.ToString()).ToHashSet(StringComparer.Ordinal);
        return
        [
            .. expected.Where(i => !actualSet.Contains(i.ToString())).Select(i => $"  missing:    {i}"),
            .. actual.Where(i => !expectedSet.Contains(i.ToString())).Select(i => $"  unexpected: {i}"),
        ];
    }
}
