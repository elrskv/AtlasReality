namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>The catalog of schema atlas as the migrations create it on an empty database (TD-13).</summary>
internal interface IExpectedSchema
{
    /// <summary>Schema atlas as the migrations up to <paramref name="migration"/> (all when null) create it on an empty database.</summary>
    /// <param name="targetConnectionString">The database being compared; the scratch database is made on its server.</param>
    /// <param name="migration">The last migration to apply, or null for all of them.</param>
    /// <param name="ct">Cancels the work.</param>
    Task<IReadOnlyList<CatalogItem>> ReadAsync(string targetConnectionString, string? migration, CancellationToken ct);
}
