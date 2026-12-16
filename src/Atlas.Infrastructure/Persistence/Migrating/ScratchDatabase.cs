namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>
/// An empty database on the same server, to see what the migrations create. It gets the structure of draft.name
/// without rows (the view atlas.name_lookup reads it) and is dropped when disposed. Made by <see cref="IScratchDatabases"/>, which
/// also does the dropping: the handle holds only the way back to it.
/// </summary>
internal sealed class ScratchDatabase(string name, string connectionString, Func<Task> drop) : IAsyncDisposable
{
    /// <summary>Name of the scratch database.</summary>
    public string Name { get; } = name;

    /// <summary>Connection string of the scratch database.</summary>
    public string ConnectionString { get; } = connectionString;

    /// <summary>Drops the scratch database.</summary>
    public async ValueTask DisposeAsync() => await drop();
}
