using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Reads the catalog of schema atlas, to compare two databases (criterion 7; TD-13).</summary>
internal interface ISchemaCatalog
{
    /// <summary>Reads the catalog of schema atlas.</summary>
    /// <param name="connection">An open connection.</param>
    /// <param name="transaction">The transaction to read in, or null.</param>
    /// <param name="ct">Cancels the read.</param>
    Task<IReadOnlyList<CatalogItem>> ReadAsync(NpgsqlConnection connection, NpgsqlTransaction? transaction, CancellationToken ct);
}
