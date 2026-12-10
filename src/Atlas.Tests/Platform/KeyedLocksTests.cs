using Atlas.Api.Features.Travel;

namespace Atlas.Tests.Platform;

public sealed class KeyedLocksTests
{
    [Fact]
    public async Task The_second_holder_of_a_key_waits_for_the_first_and_other_keys_do_not()
    {
        CancellationToken ct = TestContext.Current.CancellationToken;
        var locks = new KeyedLocks();
        IDisposable first = await locks.EnterAsync("a", ct);

        using IDisposable other = await locks.EnterAsync("b", ct);
        Task<IDisposable> second = locks.EnterAsync("a", ct);
        await Task.Delay(100, ct);
        Assert.False(second.IsCompleted);
        first.Dispose();

        using IDisposable got = await second.WaitAsync(TimeSpan.FromSeconds(5), ct);
    }

    [Fact]
    public async Task A_cancelled_wait_does_not_keep_the_key_and_a_key_can_be_taken_again_after_the_last_holder()
    {
        CancellationToken ct = TestContext.Current.CancellationToken;
        var locks = new KeyedLocks();
        IDisposable first = await locks.EnterAsync("a", ct);
        using var cancel = new CancellationTokenSource();
        Task<IDisposable> waiting = locks.EnterAsync("a", cancel.Token);
        await cancel.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => waiting);

        first.Dispose();
        first.Dispose();

        using IDisposable again = await locks.EnterAsync("a", ct).WaitAsync(TimeSpan.FromSeconds(5), ct);
    }
}
