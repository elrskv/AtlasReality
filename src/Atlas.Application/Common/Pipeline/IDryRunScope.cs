namespace Atlas.Service.Platform.Pipeline;

/// <summary>Something that holds a write transaction which a dry run must roll back: the write DbContext.</summary>
internal interface IDryRunScope
{
    Task RollBackAsync(CancellationToken ct);
}
