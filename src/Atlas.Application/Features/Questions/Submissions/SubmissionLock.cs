using System.Collections.Concurrent;

namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>The lock of the numbers of submission: a dictionary of the numbers held now; a singleton (spec B001, clarification
/// 17).</summary>
internal sealed class SubmissionLock : ISubmissionLock
{
    private readonly ConcurrentDictionary<Guid, Entry> _entries = new();

    /// <inheritdoc />
    public SubmissionAttempt TryEnter(Guid id)
    {
        var entry = new Entry();
        while (true)
        {
            if (_entries.TryAdd(id, entry))
            {
                return new SubmissionAttempt(new Lease(this, id, entry), null);
            }

            // The holder may let go between the two calls: then the number is free again and the loop takes it.
            if (_entries.TryGetValue(id, out Entry? holder))
            {
                return new SubmissionAttempt(null, holder.Hold());
            }
        }
    }

    /// <inheritdoc />
    public SubmissionHold? Peek(Guid id) => _entries.TryGetValue(id, out Entry? holder) ? holder.Hold() : null;

    // Removes the entry only if it is still this one, then lets the waiters go: they find the number free.
    private void Release(Guid id, Entry entry)
    {
        _entries.TryRemove(new KeyValuePair<Guid, Entry>(id, entry));
        entry.Settle();
    }

    private sealed class Entry
    {
        private readonly TaskCompletionSource _settled = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly object _gate = new();
        private SubmissionPhase _phase = SubmissionPhase.Checking;
        private string? _fingerprint;

        public SubmissionHold Hold()
        {
            lock (_gate)
            {
                return new SubmissionHold(_phase, _fingerprint, _settled.Task);
            }
        }

        public void Execute(string fingerprint)
        {
            lock (_gate)
            {
                _phase = SubmissionPhase.Executing;
                _fingerprint = fingerprint;
            }

            Settle();
        }

        public void Settle() => _settled.TrySetResult();
    }

    private sealed class Lease(SubmissionLock owner, Guid id, Entry entry) : ISubmissionLease
    {
        private int _released;

        public void Execute(string fingerprint) => entry.Execute(fingerprint);

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _released, 1) == 0)
            {
                owner.Release(id, entry);
            }
        }
    }
}
