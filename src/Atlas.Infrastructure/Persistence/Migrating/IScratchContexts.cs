namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Makes a write context on a scratch database, apart from the context the command gets for the target (TD-13).</summary>
internal interface IScratchContexts
{
    /// <summary>A context on the given database; the caller disposes it.</summary>
    /// <param name="connectionString">Connection string of the scratch database.</param>
    AtlasDbContext Create(string connectionString);
}
