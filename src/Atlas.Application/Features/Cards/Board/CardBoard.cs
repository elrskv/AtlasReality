using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards.Board;

/// <summary>
/// The memory of the service about cards: who writes now, which versions wait for a check, which places of the daily cap are taken and
/// the queue. A singleton under one lock and one counter of changes, so that a reader gets the marks of a knowledge in one call and
/// the moves "place taken, state set, committed, queued, <c>cardWriting</c> off" never drift apart (plan B003, decision 2). Not a
/// cache (standard §9): it holds what happens in this process now, nothing that could be read from the database. Its guarantees are
/// for one instance of the service (ADR 0010, supplement 1, point 6).
/// <para>
/// <b>The invariant of the checks.</b> For each knowledge the board knows the newest committed version of its description: the one a
/// write confirmed, a check wrote, or a request or a rescan read as current. Only that version holds a state, a place of the daily cap
/// or an entry of the queue. Every operation that meets an older version (<see cref="Reserve"/>, <see cref="Withdraw"/>,
/// <see cref="Confirm"/>, <see cref="Request"/>, <see cref="TakeAsync"/>, <see cref="GiveBack"/>, <see cref="Attempted"/>,
/// <see cref="Settle"/>, <see cref="Verified"/>, <see cref="Refill"/>) takes its state away and lets its place go, and never queues
/// it; a place that goes this way is handed to the newest version when that one waits for room (<c>deferred</c>). Two kinds of places
/// are not the newest version's by design: the place of a version just written and not yet committed (it is newer than the newest,
/// and becomes it at <see cref="Confirm"/> or goes at <see cref="Withdraw"/>), and the place of a version in flight, which only its
/// own check lets go (<see cref="Attempted"/> - the row of the attempt counts from then - or <see cref="Settle"/>).
/// </para>
/// </summary>
/// <param name="time">The clock of the wait for a card in the queue.</param>
internal sealed class CardBoard(TimeProvider time) : ICardLock, ICheckBoard, IVerificationConsumer, ICardMarks, IDisposable
{
    private readonly Lock _gate = new();
    private readonly Dictionary<int, Entry> _entries = [];
    private readonly Dictionary<int, (int KnowledgeId, CardCheck State)> _checks = [];
    private readonly Dictionary<int, int> _newest = [];
    private readonly Dictionary<int, int> _slots = [];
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
            // A version older than the newest known gets nothing (it cannot be just written, but the invariant is kept everywhere).
            if (IsStale(knowledgeId, descriptionId))
            {
                return false;
            }

            // A newer version of the knowledge takes over the place and the queue entry of an older one that was not taken yet.
            bool room = TakeOver(knowledgeId, descriptionId) || attemptsToday + _slots.Count < cap;
            if (room)
            {
                _slots[descriptionId] = knowledgeId;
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

            // The older version gets back what it gave, unless it has stopped being the newest meanwhile.
            bool handedOver = _handoffs.Remove(descriptionId, out QueuedCard older);
            if (handedOver && IsPending(older.DescriptionId) && !IsStale(older.KnowledgeId, older.DescriptionId)
                && !_queued.ContainsKey(older.KnowledgeId))
            {
                _slots[older.DescriptionId] = older.KnowledgeId;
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
            if (IsStale(knowledgeId, descriptionId))
            {
                Forget(descriptionId);
                return;
            }

            Learn(knowledgeId, descriptionId);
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
            if (IsStale(knowledgeId, descriptionId))
            {
                return RequestOutcome.Stale;
            }

            // The request read the version as current, so it is committed: it may be newer than what the board has heard of.
            Learn(knowledgeId, descriptionId);

            // Only the requested version counts: an older one in flight does not stand for it.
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

            _slots[descriptionId] = knowledgeId;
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
            // The row of the attempt counts from now: the place is spent, not handed over.
            _slots.Remove(descriptionId);
        }
    }

    /// <inheritdoc />
    public void Settle(int descriptionId, CardCheck? state)
    {
        lock (_gate)
        {
            SettleLocked(descriptionId, state);
        }
    }

    /// <inheritdoc />
    public void Verified(int knowledgeId, int descriptionId, int verifiedId)
    {
        lock (_gate)
        {
            SettleLocked(descriptionId, null);
            Learn(knowledgeId, verifiedId);
        }
    }

    // Under the lock of the board. The place goes (to the newest version when this one is stale); a state is set only for a version
    // that is still the newest and still has one.
    private void SettleLocked(int descriptionId, CardCheck? state)
    {
        FreePlace(descriptionId);
        if (!_checks.TryGetValue(descriptionId, out (int KnowledgeId, CardCheck State) check))
        {
            return;
        }

        if (state is { } next && !IsStale(check.KnowledgeId, descriptionId))
        {
            SetCheck(check.KnowledgeId, descriptionId, next);
            return;
        }

        _checks.Remove(descriptionId);
        _version++;
    }

    /// <inheritdoc />
    public int Refill(IReadOnlyList<QueuedCard> newestFirst, int attemptsToday, int cap)
    {
        lock (_gate)
        {
            // 1. The rescan read the versions some time ago. What it read is committed and is learnt; then each card is the newest
            // version the board knows, and only if that one waits for a check (deferred or failed): a stale version never takes a place.
            var cards = new List<QueuedCard>();
            foreach (QueuedCard read in newestFirst)
            {
                Learn(read.KnowledgeId, read.DescriptionId);
                if (NewestWaiting(read, out QueuedCard card))
                {
                    cards.Add(card);
                }
            }

            // 2. The room is counted after the stale places went, and 3. goes to the newest versions first, as they are now.
            int room = cap - attemptsToday - _slots.Count;
            int queued = 0;
            foreach (QueuedCard card in cards.DistinctBy(c => c.KnowledgeId).OrderByDescending(c => c.DescriptionId))
            {
                bool busy = _inFlight?.KnowledgeId == card.KnowledgeId || _queued.ContainsKey(card.KnowledgeId);
                if (busy || IsPending(card.DescriptionId))
                {
                    continue;
                }

                if (room > 0)
                {
                    room--;
                    queued++;
                    _slots[card.DescriptionId] = card.KnowledgeId;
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

            // A ticket whose version stopped being the newest, or stopped waiting, goes no further: its place goes, to the newest
            // version when that one waits for room.
            if (!IsPending(ticket.DescriptionId) || IsStale(ticket.KnowledgeId, ticket.DescriptionId))
            {
                FreePlace(ticket.DescriptionId);
                return;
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

    // The first card of the queue whose version is the newest and still waits; one that was forgotten meanwhile is passed by and its
    // place goes.
    private VerificationTicket? TryTake()
    {
        lock (_gate)
        {
            while (_queue.First is { } node)
            {
                QueuedCard card = node.Value;
                _queue.RemoveFirst();
                _queued.Remove(card.KnowledgeId);
                if (IsPending(card.DescriptionId) && !IsStale(card.KnowledgeId, card.DescriptionId))
                {
                    _inFlight = new VerificationTicket(card.KnowledgeId, card.DescriptionId);
                    return _inFlight;
                }

                FreePlace(card.DescriptionId);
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

    // Under the lock of the board. The version is committed: when it is newer than the newest known, it becomes the newest, and every
    // older version of the knowledge loses its state, its queue entry and its place - except the place of a check in flight, which the
    // check lets go itself. A place that went is handed to the new newest version when it waits for room.
    private void Learn(int knowledgeId, int descriptionId)
    {
        if (_newest.TryGetValue(knowledgeId, out int known) && known >= descriptionId)
        {
            return;
        }

        _newest[knowledgeId] = descriptionId;
        if (_queued.TryGetValue(knowledgeId, out LinkedListNode<QueuedCard>? node) && node.Value.DescriptionId < descriptionId)
        {
            Dequeue(knowledgeId);
        }

        List<int> states = [.. _checks.Where(c => c.Value.KnowledgeId == knowledgeId && c.Key < descriptionId).Select(c => c.Key)];
        foreach (int version in states)
        {
            _checks.Remove(version);
            _version++;
        }

        List<int> places = [.. _slots
            .Where(s => s.Value == knowledgeId && s.Key < descriptionId && _inFlight?.DescriptionId != s.Key)
            .Select(s => s.Key)];
        foreach (int version in places)
        {
            _slots.Remove(version);
        }

        if (places.Count > 0)
        {
            HandToNewest(knowledgeId);
        }
    }

    // Under the lock of the board. A stale version that met an operation: its state and its place go.
    private void Forget(int descriptionId)
    {
        if (_checks.Remove(descriptionId))
        {
            _version++;
        }

        FreePlace(descriptionId);
    }

    // Under the lock of the board. The place of the version goes; the place of a stale version is handed to the newest one.
    private void FreePlace(int descriptionId)
    {
        if (_slots.Remove(descriptionId, out int knowledgeId) && IsStale(knowledgeId, descriptionId))
        {
            HandToNewest(knowledgeId);
        }
    }

    // Under the lock of the board. A place that an older version gave up goes to the newest version if it waits for room: it is
    // pending and queued at once. Otherwise the place is simply free.
    private void HandToNewest(int knowledgeId)
    {
        if (!_newest.TryGetValue(knowledgeId, out int newest) || _slots.ContainsKey(newest) || _inFlight?.DescriptionId == newest
            || !_checks.TryGetValue(newest, out (int KnowledgeId, CardCheck State) check) || check.State != CardCheck.Deferred)
        {
            return;
        }

        _slots[newest] = knowledgeId;
        SetCheck(knowledgeId, newest, CardCheck.Pending);
        Enqueue(new QueuedCard(knowledgeId, newest));
    }

    private bool IsStale(int knowledgeId, int descriptionId) =>
        _newest.TryGetValue(knowledgeId, out int newest) && newest > descriptionId;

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
