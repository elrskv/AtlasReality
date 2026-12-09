namespace Atlas.Application.Common.Pipeline;

/// <summary>Something that holds a write transaction which a dry run must roll back: the write DbContext.</summary>
public interface IDryRunScope
{
    Task RollBackAsync(CancellationToken ct);
}
