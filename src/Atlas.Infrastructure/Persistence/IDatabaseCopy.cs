namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// Whether the connected database is a copy made by <c>New-Copy.ps1</c>: a dry run is allowed only on a copy (spec B001, scope item 20,
/// ADR 0002). The one thing Atlas.Api sees of the mark.
/// </summary>
public interface IDatabaseCopy
{
    /// <summary>
    /// True when the database carries the mark of a copy. The answer is read once and kept until the service restarts; a failed read is
    /// not kept and is thrown to the caller (spec B001, clarification 28).
    /// </summary>
    /// <param name="cancellationToken">Cancels the read.</param>
    Task<bool> IsCopyAsync(CancellationToken cancellationToken);
}
