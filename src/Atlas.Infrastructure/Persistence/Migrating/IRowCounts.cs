using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Reads how many rows every table of schema atlas holds, for the report of <c>migrate</c> (criterion 5; TD-13).</summary>
internal interface IRowCounts
{
    /// <summary>Counts the rows of every table of schema atlas except the migrations history.</summary>
    /// <param name="connection">An open connection to the database.</param>
    /// <param name="ct">Cancels the counting.</param>
    Task<IReadOnlyDictionary<string, long>> ReadAsync(NpgsqlConnection connection, CancellationToken ct);
}
