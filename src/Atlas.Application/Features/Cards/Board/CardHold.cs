namespace Atlas.Application.Features.Cards.Board;

/// <summary>The hold of the lock of one knowledge; letting it go lets the next waiter in. Safe to dispose twice.</summary>
internal sealed class CardHold(Action release) : IDisposable, IAsyncDisposable
{
    private int _released;

    /// <inheritdoc />
    public void Dispose()
    {
        if (Interlocked.Exchange(ref _released, 1) == 0)
        {
            release();
        }
    }

    /// <inheritdoc />
    public ValueTask DisposeAsync()
    {
        Dispose();
        return ValueTask.CompletedTask;
    }
}
