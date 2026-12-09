namespace Atlas.Application.Common.Pipeline;

/// <summary>Something that holds a write transaction which a dry run must roll back: the write DbContext.</summary>
public interface IDryRunScope
{
    /// <summary>Rolls back the write transaction if one was opened; does nothing otherwise.</summary>
    /// <param name="ct">Cancels the rollback; the behavior passes none, so it always completes.</param>
    Task RollBackAsync(CancellationToken ct);
}
