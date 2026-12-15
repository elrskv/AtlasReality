namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// Remembers the answer "a copy" or "not a copy" until the service restarts. No lock: two first requests at once may both read, the
/// answer is the same.
/// </summary>
/// <param name="source">Reads the comment of the database.</param>
internal sealed class DatabaseCopy(ICopyMarkSource source) : IDatabaseCopy
{
    private const int Unknown = 0;
    private const int Copy = 1;
    private const int NotCopy = 2;

    private volatile int _known;

    /// <inheritdoc />
    public async Task<bool> IsCopyAsync(CancellationToken cancellationToken)
    {
        if (_known != Unknown)
        {
            return _known == Copy;
        }

        // A read that throws leaves the answer unknown: the next call reads again.
        bool copy = CopyMark.Is(await source.ReadAsync(cancellationToken));
        _known = copy ? Copy : NotCopy;
        return copy;
    }
}
