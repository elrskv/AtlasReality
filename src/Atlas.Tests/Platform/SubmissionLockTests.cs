using Atlas.Application.Features.Questions.Submissions;

namespace Atlas.Tests.Platform;

/// <summary>The lock of the numbers of submission (spec B001, clarification 17; ADR 0010, addendum 2): no database, no clock.</summary>
public sealed class SubmissionLockTests
{
    private static readonly Guid Id = Guid.Parse("11111111-2222-4333-8444-555555555555");

    [Fact]
    public void A_free_number_is_taken_in_the_phase_checking_and_a_second_attempt_sees_the_holder()
    {
        var locks = new SubmissionLock();

        SubmissionAttempt first = locks.TryEnter(Id);
        SubmissionAttempt second = locks.TryEnter(Id);

        Assert.NotNull(first.Lease);
        Assert.Null(first.Hold);
        Assert.Null(second.Lease);
        Assert.Equal(SubmissionPhase.Checking, second.Hold!.Phase);
        Assert.Null(second.Hold.Fingerprint);
        Assert.False(second.Hold.Settled.IsCompleted);
    }

    [Fact]
    public void Executing_gives_the_holder_a_fingerprint_and_lets_the_waiters_go()
    {
        var locks = new SubmissionLock();
        using ISubmissionLease lease = locks.TryEnter(Id).Lease!;
        SubmissionHold waiting = locks.Peek(Id)!;

        lease.Execute("v1:abc");

        Assert.True(waiting.Settled.IsCompleted);
        SubmissionHold now = locks.Peek(Id)!;
        Assert.Equal(SubmissionPhase.Executing, now.Phase);
        Assert.Equal("v1:abc", now.Fingerprint);
        Assert.True(now.Settled.IsCompleted);
        Assert.Equal(SubmissionPhase.Executing, locks.TryEnter(Id).Hold!.Phase);
    }

    [Fact]
    public async Task Letting_go_frees_the_number_and_lets_the_waiters_go()
    {
        var locks = new SubmissionLock();
        ISubmissionLease lease = locks.TryEnter(Id).Lease!;
        SubmissionHold waiting = locks.Peek(Id)!;

        lease.Dispose();

        await waiting.Settled.WaitAsync(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken);
        Assert.Null(locks.Peek(Id));
        Assert.NotNull(locks.TryEnter(Id).Lease);
    }

    [Fact]
    public void A_lease_that_is_disposed_twice_does_not_free_the_number_of_the_next_holder()
    {
        var locks = new SubmissionLock();
        ISubmissionLease old = locks.TryEnter(Id).Lease!;
        old.Dispose();
        ISubmissionLease next = locks.TryEnter(Id).Lease!;

        old.Dispose();

        Assert.NotNull(locks.Peek(Id));
        next.Dispose();
        Assert.Null(locks.Peek(Id));
    }

    [Fact]
    public void Numbers_do_not_hold_each_other()
    {
        var locks = new SubmissionLock();
        using ISubmissionLease one = locks.TryEnter(Id).Lease!;

        SubmissionAttempt other = locks.TryEnter(Guid.NewGuid());

        Assert.NotNull(other.Lease);
        other.Lease.Dispose();
        Assert.NotNull(locks.Peek(Id));
    }

    [Fact]
    public void Only_one_of_many_simultaneous_attempts_takes_the_number()
    {
        var locks = new SubmissionLock();

        SubmissionAttempt[] attempts = [.. Enumerable.Range(0, 64).AsParallel().Select(_ => locks.TryEnter(Id))];

        Assert.Single(attempts, a => a.Lease is not null);
        Assert.Equal(63, attempts.Count(a => a.Hold is not null));
    }
}
