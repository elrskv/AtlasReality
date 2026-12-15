namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// Reads the comment of the connected database; tests put their own source in its place to play a database without the mark.
/// </summary>
internal interface ICopyMarkSource
{
    /// <summary>The comment of the database the service is connected to; null when it has none.</summary>
    /// <param name="cancellationToken">Cancels the read.</param>
    Task<string?> ReadAsync(CancellationToken cancellationToken);
}
