namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// A point where two requests meet: each waits at <see cref="ArriveAsync"/> until the other has come, so that both have read the same
/// state of the database before either writes. The wait ends after thirty seconds whatever happens, and the test judges by the facts.
/// </summary>
public sealed class PairBarrier
{
    private readonly TaskCompletionSource _both = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _arrived;

    /// <summary>True when the two requests were at the barrier together.</summary>
    public bool BothArrived => _both.Task.IsCompletedSuccessfully;

    /// <summary>Called by a request: says it is here and waits for the other one.</summary>
    public async Task ArriveAsync()
    {
        if (Interlocked.Increment(ref _arrived) == 2)
        {
            _both.TrySetResult();
        }

        await _both.Task.WaitAsync(TimeSpan.FromSeconds(30));
    }
}
