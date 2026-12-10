namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// A point where a request stops until the test lets it go: the request calls <see cref="PassAsync"/> and waits; the test waits for
/// <see cref="ReachedAsync"/> to know the request is there, does what it needs, and calls <see cref="Open"/>.
/// </summary>
public sealed class Gate
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(30);

    private readonly TaskCompletionSource _reached = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _open = new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>Called by the request: says it is here and waits to be let go.</summary>
    public async Task PassAsync(CancellationToken ct = default)
    {
        _reached.TrySetResult();
        await _open.Task.WaitAsync(Patience, ct);
    }

    /// <summary>Waits until a request has come to the gate; fails the test rather than hanging when none comes.</summary>
    public Task ReachedAsync() => _reached.Task.WaitAsync(Patience, TestContext.Current.CancellationToken);

    /// <summary>Lets every request at the gate, now and later, go.</summary>
    public void Open() => _open.TrySetResult();
}
