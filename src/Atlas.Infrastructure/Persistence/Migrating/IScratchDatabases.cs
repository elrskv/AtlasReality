namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Makes empty scratch databases on the server of a target database (TD-13).</summary>
internal interface IScratchDatabases
{
    /// <summary>Creates the scratch database on the server of the target.</summary>
    /// <param name="targetConnectionString">The database being compared; its server and the shape of <c>draft.name</c> are used.</param>
    /// <param name="ct">Cancels the creation.</param>
    Task<ScratchDatabase> CreateAsync(string targetConnectionString, CancellationToken ct);
}
