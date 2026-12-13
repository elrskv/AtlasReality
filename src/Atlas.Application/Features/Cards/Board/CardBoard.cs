using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards.Board;

/// <summary>
/// The memory of the service about cards: who writes now, which versions wait for a check, which places of the daily cap are taken and
/// the queue. A singleton under one lock and one counter of changes, so that a reader gets the marks of a knowledge in one call and
/// the moves "place taken, state set, committed, queued, <c>cardWriting</c> off" never drift apart (plan B003, decision 2). Not a
/// cache (standard §9): it holds what happens in this process now, nothing that could be read from the database. Its guarantees are
/// for one instance of the service (ADR 0010, supplement 1, point 6).
/// </summary>
/// <param name="time">The clock of the wait for a card in the queue.</param>
internal sealed class CardBoard(TimeProvider time) : ICardLock, ICheckBoard, IVerificationConsumer, ICardMarks, IDisposable
{
    private readonly Lock _gate = new();
    private readonly Dictionary<int, Entry> _entries = [];
    private readonly Dictionary<int, (int KnowledgeId, CardCheck State)> _checks = [];
    private readonly Dictionary<int, int> _newest = [];
    private readonly HashSet<int> _slots = [];
    private readonly Dictionary<int, QueuedCard> _handoffs = [];
    private readonly LinkedList<QueuedCard> _queue = new();
    private readonly Dictionary<int, LinkedListNode<QueuedCard>> _queued = [];
    private readonly SemaphoreSlim _signal = new(0, int.MaxValue);
    private VerificationTicket? _inFlight;
    private long _version;
    private bool _scanned;

    /// <inheritdoc />
    public SemaphoreSlim Gate { get; } = new(1, 1);

    /// <inheritdoc />
    public void Dispose()
    {
        _signal.Dispose();
        Gate.Dispose();
    }

    /// <inheritdoc />
    public Task<CardHold> EnterWritingAsync(int knowledgeId, bool visible, CancellationToken ct) =>
        EnterAsync(knowledgeId, visible ? CardMode.Writing : CardMode.DryWriting, ct);

    /// <inheritdoc />
    public Task<CardHold> EnterApplyingAsync(int knowledgeId, CancellationToken ct) =>
        EnterAsync(knowledgeId, CardMode.Applying, ct);

    /// <inheritdoc />
    public CardMarksSnapshot Read(int knowledgeId)
    {
        lock (_gate)
        {
            bool writing = _entries.TryGetValue(knowledgeId, out Entry? entry) && entry.Mode == CardMode.Writing;
            var checks = _checks
                .Where(c => c.Value.KnowledgeId == knowledgeId)
                .ToDictionary(c => c.Key, c => c.Value.State);
            return new CardMarksSnapshot(_version, writing, checks, _scanned);
        }
    }

    private async Task<CardHold> EnterAsync(int knowledgeId, CardMode wanted, CancellationToken ct)
    {
        LinkedListNode<Waiter> waiting;
        Entry entry;
        lock (_gate)
        {
            if (!_entries.TryGetValue(knowledgeId, out Entry? known))
            {
                known = new Entry();
                _entries[knowledgeId] = known;
            }

            entry = known;
            // A command of the author never waits behind another one: 409 at once. Only the short write of a check is waited for.
            if (wanted != CardMode.Applying && entry.Mode is CardMode.Writing or CardMode.DryWriting)
            {
                throw new CardInProgressException();
            }

            if (entry.Mode == CardMode.None)
            {
                Take(entry, wanted);
                return new CardHold(() => Release(knowledgeId, entry));
            }

            waiting = entry.Waiters.AddLast(new Waiter(wanted));
        }

        await WaitForTurnAsync(knowledgeId, entry, waiting, ct);
        return new CardHold(() => Release(knowledgeId, entry));
    }

    // Waits for the handover of Release. A cancelled wait leaves the line; when the lock was handed over at the same moment, the
    // lock is let go at once so that nobody waits for a holder that is gone.
    private async Task WaitForTurnAsync(int knowledgeId, Entry entry, LinkedListNode<Waiter> waiting, CancellationToken ct)
    {
        try
        {
            await waiting.Value.Granted.Task.WaitAsync(ct);
        }
        catch (OperationCanceledException)
        {
            bool handedOver;
            lock (_gate)
            {
                handedOver = waiting.List is null;
                if (!handedOver)
                {
                    entry.Waiters.Remove(waiting);
                }
            }

            if (handedOver)
            {
                Release(knowledgeId, entry);
            }

            throw;
        }
    }

    // Under the lock of the board; the mode of a visible write is what the reader calls cardWriting.
    private void Take(Entry entry, CardMode mode)
    {
        entry.Mode = mode;
        if (mode == CardMode.Writing)
        {
            _version++;
        }
    }

    // Hands the lock to the first in the line at once, under the lock of the board: a newcomer never sees a free lock that a waiter
    // is about to take, so "409 at once" holds.
    private void Release(int knowledgeId, Entry entry)
    {
        lock (_gate)
        {
            if (entry.Mode == CardMode.Writing)
            {
                _version++;
            }

            entry.Mode = CardMode.None;
            LinkedListNode<Waiter>? next = entry.Waiters.First;
            if (next is null)
            {
                _entries.Remove(knowledgeId);
                return;
            }

            entry.Waiters.RemoveFirst();
            Take(entry, next.Value.Mode);
            next.Value.Granted.TrySetResult();
        }
    }

    /// <inheritdoc />
    public bool Reserve(int knowledgeId, int descriptionId, int attemptsToday, int cap)
    {
        lock (_gate)
        {
            // A newer version of the knowledge takes over the place and the queue entry of an older one that was not taken yet.
            bool room = TakeOver(knowledgeId, descriptionId) || attemptsToday + _slots.Count < cap;
            if (room)
            {
                _slots.Add(descriptionId);
            }

            SetCheck(knowledgeId, descriptionId, room ? CardCheck.Pending : CardCheck.Deferred);
            return room;
        }
    }

    /// <inheritdoc />
    public void Withdraw(int descriptionId)
    {
        lock (_gate)
        {
            _slots.Remove(descriptionId);
            if (_checks.Remove(descriptionId))
            {
                _version++;
            }

            bool handedOver = _handoffs.Remove(descriptionId, out QueuedCard older);
            if (handedOver && IsPending(older.DescriptionId) && !_queued.ContainsKey(older.KnowledgeId))
            {
                _slots.Add(older.DescriptionId);
                _queued[older.KnowledgeId] = _queue.AddFirst(older);
                _signal.Release();
                _version++;
            }
        }
    }

    // Under the lock of the board. The older version leaves the queue and gives its place; Withdraw gives both back.
    private bool TakeOver(int knowledgeId, int descriptionId)
    {
        if (!_queued.TryGetValue(knowledgeId, out LinkedListNode<QueuedCard>? node))
        {
            return false;
        }

        QueuedCard older = node.Value;
        if (older.DescriptionId == descriptionId || !IsPending(older.DescriptionId) || !_slots.Remove(older.DescriptionId))
        {
            return false;
        }

        Dequeue(knowledgeId);
        _handoffs[descriptionId] = older;
        return true;
    }

    /// <inheritdoc />
    public void Confirm(int knowledgeId, int descriptionId)
    {
        lock (_gate)
        {
            _handoffs.Remove(descriptionId);
            _newest[knowledgeId] = Math.Max(descriptionId, _newest.GetValueOrDefault(knowledgeId));
            ForgetOlder(knowledgeId, descriptionId);
            if (IsPending(descriptionId))
            {
                Enqueue(new QueuedCard(knowledgeId, descriptionId));
            }
            else
            {
                Dequeue(knowledgeId);
            }
        }
    }

    /// <inheritdoc />
    public RequestOutcome Request(int knowledgeId, int descriptionId, int attemptsToday, int cap)
    {
        lock (_gate)
        {
            // A request that read the version before a newer one was confirmed must not put the old version in the place of the new.
            if (_newest.TryGetValue(knowledgeId, out int newest) && newest > descriptionId)
            {
                return RequestOutcome.Stale;
            }

            // Only the requested version counts: an older one in flight or in the queue does not stand for it.
            bool flying = _inFlight?.DescriptionId == descriptionId && IsPending(descriptionId);
            bool queued = _queued.TryGetValue(knowledgeId, out LinkedListNode<QueuedCard>? node)
                && node.Value.DescriptionId == descriptionId;
            if (flying || IsPending(descriptionId) || queued)
            {
                return RequestOutcome.AlreadyQueued;
            }

            if (attemptsToday + _slots.Count >= cap)
            {
                return RequestOutcome.NoRoom;
            }

            _slots.Add(descriptionId);
            SetCheck(knowledgeId, descriptionId, CardCheck.Pending);
            Enqueue(new QueuedCard(knowledgeId, descriptionId));
            return RequestOutcome.Queued;
        }
    }

    /// <inheritdoc />
    public void Attempted(int descriptionId)
    {
        lock (_gate)
        {
            _slots.Remove(descriptionId);
        }
    }

    /// <inheritdoc />
    public void Settle(int descriptionId, CardCheck? state)
    {
        lock (_gate)
        {
            _slots.Remove(descriptionId);
            if (!_checks.TryGetValue(descriptionId, out (int KnowledgeId, CardCheck State) check))
            {
                return;
            }

            if (state is { } next)
            {
                SetCheck(check.KnowledgeId, descriptionId, next);
                return;
            }

            _checks.Remove(descriptionId);
            _version++;
        }
    }

    /// <inheritdoc />
    public int Refill(IReadOnlyList<QueuedCard> newestFirst, int attemptsToday, int cap)
    {
        lock (_gate)
        {
            int room = cap - attemptsToday - _slots.Count;
            int queued = 0;
            foreach (QueuedCard read in newestFirst)
            {
                // The rescan read the version some time ago: a newer one may have been confirmed since. The place goes to the newest
                // version the board knows, and only if it waits for one (deferred or failed); a stale version never takes a place.
                if (!NewestWaiting(read, out QueuedCard card))
                {
                    continue;
                }

                bool busy = _inFlight?.KnowledgeId == card.KnowledgeId || _queued.ContainsKey(card.KnowledgeId);
                if (busy || IsPending(card.DescriptionId))
                {
                    continue;
                }

                if (room > 0)
                {
                    room--;
                    queued++;
                    _slots.Add(card.DescriptionId);
                    SetCheck(card.KnowledgeId, card.DescriptionId, CardCheck.Pending);
                    Enqueue(card);
                }
                else
                {
                    SetCheck(card.KnowledgeId, card.DescriptionId, CardCheck.Deferred);
                }
            }

            _scanned = true;
            _version++;
            return queued;
        }
    }

    // Under the lock of the board. The card as the board sees it now: the one that was read when it is the newest known version, the
    // newest one when it waits for a check, nothing when the newest has nothing to wait for (it is checked, or unknown to the board).
    private bool NewestWaiting(QueuedCard read, out QueuedCard card)
    {
        card = read;
        if (!_newest.TryGetValue(read.KnowledgeId, out int newest) || newest <= read.DescriptionId)
        {
            return true;
        }

        if (!_checks.TryGetValue(newest, out (int KnowledgeId, CardCheck State) check) || check.State is CardCheck.Done or CardCheck.None)
        {
            return false;
        }

        card = new QueuedCard(read.KnowledgeId, newest);
        return true;
    }

    /// <inheritdoc />
    public async Task<VerificationTicket?> TakeAsync(TimeSpan wait, CancellationToken ct)
    {
        using var timeout = new CancellationTokenSource(wait < TimeSpan.Zero ? TimeSpan.Zero : wait, time);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, timeout.Token);
        while (true)
        {
            if (TryTake() is { } ticket)
            {
                return ticket;
            }

            try
            {
                await _signal.WaitAsync(linked.Token);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                return null;
            }
        }
    }

    /// <inheritdoc />
    public void GiveBack(VerificationTicket ticket)
    {
        lock (_gate)
        {
            if (_inFlight == ticket)
            {
                _inFlight = null;
            }

            if (_queued.ContainsKey(ticket.KnowledgeId))
            {
                return;
            }

            _queued[ticket.KnowledgeId] = _queue.AddFirst(new QueuedCard(ticket.KnowledgeId, ticket.DescriptionId));
            _signal.Release();
        }
    }

    /// <inheritdoc />
    public void Complete(VerificationTicket ticket)
    {
        lock (_gate)
        {
            if (_inFlight == ticket)
            {
                _inFlight = null;
            }
        }
    }

    // The first card of the queue whose version still waits; one that was forgotten meanwhile is passed by.
    private VerificationTicket? TryTake()
    {
        lock (_gate)
        {
            while (_queue.First is { } node)
            {
                _queue.RemoveFirst();
                _queued.Remove(node.Value.KnowledgeId);
                if (IsPending(node.Value.DescriptionId))
                {
                    _inFlight = new VerificationTicket(node.Value.KnowledgeId, node.Value.DescriptionId);
                    return _inFlight;
                }
            }

            return null;
        }
    }

    // Under the lock of the board. One place in the queue per knowledge: a newer version takes the place of the older one.
    private void Enqueue(QueuedCard card)
    {
        if (_queued.TryGetValue(card.KnowledgeId, out LinkedListNode<QueuedCard>? node))
        {
            node.Value = card;
            return;
        }

        _queued[card.KnowledgeId] = _queue.AddLast(card);
        _signal.Release();
    }

    private void Dequeue(int knowledgeId)
    {
        if (_queued.Remove(knowledgeId, out LinkedListNode<QueuedCard>? node))
        {
            _queue.Remove(node);
        }
    }

    // The states of the older versions of the knowledge go. Their places go too, except the one of a check in flight: the check
    // frees it itself (Attempted or Settle).
    private void ForgetOlder(int knowledgeId, int keep)
    {
        List<int> older = [.. _checks.Where(c => c.Value.KnowledgeId == knowledgeId && c.Key != keep).Select(c => c.Key)];
        foreach (int version in older)
        {
            _checks.Remove(version);
            if (_inFlight?.DescriptionId != version)
            {
                _slots.Remove(version);
            }

            _version++;
        }
    }

    private bool IsPending(int descriptionId) =>
        _checks.TryGetValue(descriptionId, out (int KnowledgeId, CardCheck State) check) && check.State == CardCheck.Pending;

    private void SetCheck(int knowledgeId, int descriptionId, CardCheck state)
    {
        _checks[descriptionId] = (knowledgeId, state);
        _version++;
    }

    private sealed class Entry
    {
        public CardMode Mode { get; set; }

        public LinkedList<Waiter> Waiters { get; } = new();
    }

    private sealed class Waiter(CardMode mode)
    {
        public CardMode Mode { get; } = mode;

        public TaskCompletionSource Granted { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }
}
