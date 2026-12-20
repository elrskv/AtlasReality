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
/// <b>The checks are one state machine per knowledge</b> (<c>Track</c>). It keeps the newest committed version the board has heard of
/// (confirmed by its write, written by a check, or read as current by a request, a rescan or a check) and, apart from it, at most one
/// version that is written and not yet committed, and at most one check in flight. A version is in one stage:
/// </para>
/// <list type="bullet">
/// <item><b>none</b> - nothing is kept: never seen, done, or forgotten.</item>
/// <item><b>reserved</b> - written, the commit not known yet. Shown <c>pending</c> when it has a place of its own or will inherit the
/// place of the newest version, which is queued; else <c>deferred</c>. Never in the queue.</item>
/// <item><b>deferred</b> - the newest committed version, waits for room.</item>
/// <item><b>queued</b> - the newest committed version, owns a place, shown <c>pending</c>.</item>
/// <item><b>in flight</b> - taken by the background service, shown <c>pending</c> while it is the newest. The flight owns the place
/// until the row of its attempt is written; it may be for a version that has been replaced meanwhile.</item>
/// <item><b>failed</b> - the newest committed version, its last check failed.</item>
/// </list>
/// <para><b>The transitions.</b> "Learnt" means: the version is committed and newer than the newest known.</para>
/// <list type="table">
/// <item><term>a newer version is learnt</term><description>The older one goes to none whatever its stage. Its place, when it was
/// queued, is handed to the newer version if that one is deferred (it becomes queued and keeps the turn), else it is free. A flight of
/// the older version goes on and keeps its place until its own end.</description></item>
/// <item><term>after every operation</term><description>While the board is sure of the day (below), room that is free goes to the
/// deferred versions, the newest first (I6): deferred → queued. A place the reserved version of a knowledge holds while its
/// newest version waits moves to that one, and the reserved version is its heir (I5).</description></item>
/// <item><term><c>Reserve</c></term><description>none → reserved: the heir of the place of the queued newest version, else a place of
/// its own when there is room, else no place. An older or equal version than the newest gets nothing.</description></item>
/// <item><term><c>Withdraw</c></term><description>reserved → none; its own place is handed to the newest version if that one is
/// deferred, else free. A version already learnt as committed stays as it is.</description></item>
/// <item><term><c>Confirm</c></term><description>reserved → learnt: queued with its own place or with the inherited one, else
/// deferred. Any other version → learnt, none.</description></item>
/// <item><term><c>Request</c></term><description>An older version than the newest: stale. Else the version is learnt (reserved as
/// by <c>Confirm</c>); queued or in flight: accepted as it is; none, deferred, failed: queued and accepted with the place the
/// reserved version of its knowledge holds, else with a new one when there is room; without → it stays, refused.</description></item>
/// <item><term><c>Take</c></term><description>The first queued version by turn, of a knowledge with no write reserved and no ticket
/// out → in flight; the place moves to the flight.</description></item>
/// <item><term><c>GiveBack</c></term><description>in flight, the newest, the place not spent → queued at the head. A flight of a
/// replaced version ends: its place is handed to the newest version if deferred, else free.</description></item>
/// <item><term><c>Attempted</c></term><description>in flight: the place is spent, the row of the attempt counts from now. (A check
/// sent without a ticket: queued → in flight without a place.)</description></item>
/// <item><term><c>Settle</c></term><description>in flight → failed, deferred or none, the place it still has is free; a flight of a
/// replaced version: its place is handed to the newest version if deferred. queued, deferred, failed (a check sent without a
/// ticket) → the state given, the place free. none stays none: an outcome never creates a state. "Deferred" is the word of a check
/// that found the day full: the board is not sure of the day until it is told its count again. While an attempt is in doubt
/// (<c>Doubt</c>), the place of a flight that ends is free and is not handed over; the flight whose own attempt it was keeps the
/// doubt until it ends, also after a new count.</description></item>
/// <item><term><c>Superseded</c></term><description>The current version is learnt, then <c>Settle</c> with "forget".</description></item>
/// <item><term><c>Verified</c></term><description><c>Settle</c> with "forget", then the version the check wrote is learnt:
/// none.</description></item>
/// <item><term><c>Refill</c></term><description>Each version read is learnt. Then none (when it is the version read) and failed →
/// deferred, and the room goes to all the deferred versions by the rule of every operation. queued and in flight
/// stay.</description></item>
/// <item><term><c>Complete</c></term><description>The ticket is in; a flight that got no outcome ends as failed.</description></item>
/// </list>
/// <para>
/// <b>The invariants</b>, checked after every operation in a debug build (<c>CheckInvariants</c>). (I1) A place is taken only through
/// <c>NewPlace</c>, when the attempts of today plus the places taken are below the cap, so their sum never passes it. (I2) An accepted
/// request leaves its version queued or in flight; a queued version is in the queue exactly when no write is reserved for its
/// knowledge and no ticket of it is out, and both end. (I3) Only the newest committed version is deferred, queued or failed; an older
/// one owns a place only as a flight. (I4) The queue is derived from the stages in one place (<c>Leave</c>): one entry per knowledge,
/// never for a version in flight. (I5) A place has a number and one owner - a queued version, a reserved one, a flight; it moves,
/// is spent by the row of an attempt, or is freed, and the count of the places is the count of the owners. A knowledge never holds
/// two places that wait: a reserved version owns one only while the newest version of its knowledge neither is queued nor waits for
/// room. (I6) Free room is never idle while the board is sure of the day: after every operation no version is deferred while the
/// attempts of the day, as the board counts them, plus the places taken are below the cap.
/// </para>
/// <para>
/// <b>When the board is sure of the day.</b> The database counts the attempts; the board does not keep that count as a truth of its
/// own. <c>Reserve</c>, <c>Request</c> and <c>Refill</c> come with the count read under the gate of the budget and decide by it,
/// in that step; an attempt tells the count it read before its row (<c>Counted</c>).
/// Between them (a commit, a rollback, the end of a check) the board gives free room out by the last count plus the
/// attempts written since - but only while it is sure: no attempt since that count has a write whose outcome is not known
/// (<c>Doubt</c>; also a check that found the day full when the board did not), and the day of the clock is the day of the last
/// <c>Refill</c>. Otherwise the day is full for the deferred versions: an attempt in doubt waits for the next count, a new day waits
/// for its rescan, where all the cards compete, the newest first.
/// </para>
/// <para>
/// <b>Only work in progress.</b> A knowledge is kept only while it has work - a stage other than none, a reserved version, a flight,
/// a ticket out - and is forgotten with the last of it, in the operation that ends it (ADR 0011, point 2). A request for a knowledge
/// the board does not know trusts the version it read, unless the board forgot some knowledge after that read
/// (<see cref="Forgets"/>): then it reads again.
/// </para>
/// </summary>
/// <param name="time">The clock of the wait for a card in the queue.</param>
internal sealed partial class CardBoard(TimeProvider time) : ICardLock, ICheckBoard, IVerificationConsumer, ICardMarks, IDisposable
{
    private readonly Lock _gate = new();
    private readonly Dictionary<int, Entry> _entries = [];
    private readonly Dictionary<int, Track> _tracks = [];
    private readonly SortedSet<(long Turn, int KnowledgeId)> _queue = [];
    private readonly SemaphoreSlim _signal = new(0, int.MaxValue);
    private int _places;
    private int _spent;
    private int _cap;
    private bool _counted;
    private DateOnly? _refilled;
    private long _tail;
    private long _head;
    private long _version;
    private long _forgets;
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
    public Task<CardHold> EnterProposingAsync(int knowledgeId, CancellationToken ct) =>
        EnterAsync(knowledgeId, CardMode.Proposing, ct);

    /// <inheritdoc />
    public Task<CardHold> EnterApplyingAsync(int knowledgeId, CancellationToken ct) =>
        EnterAsync(knowledgeId, CardMode.Applying, ct);

    /// <inheritdoc />
    public CardMarksSnapshot Read(int knowledgeId)
    {
        lock (_gate)
        {
            CardMode held = _entries.TryGetValue(knowledgeId, out Entry? entry) ? entry.Mode : CardMode.None;
            var checks = new Dictionary<int, CardCheck>();
            if (_tracks.TryGetValue(knowledgeId, out Track? track))
            {
                if (track.Newest is { } newest && track.Shown is { } state)
                {
                    checks[newest] = state;
                }

                if (track.Draft is { } written)
                {
                    checks[written.Id] = track.DraftPending ? CardCheck.Pending : CardCheck.Deferred;
                }
            }

            return new CardMarksSnapshot(_version, held == CardMode.Writing, held == CardMode.Proposing, checks, _scanned);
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
            Refuse(entry.Mode, wanted);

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

    // A check always waits its turn, and everybody waits behind a check; a command of the author is refused by what holds the lock.
    private static void Refuse(CardMode held, CardMode wanted)
    {
        if (wanted == CardMode.Applying)
        {
            return;
        }

        if (held is CardMode.Writing or CardMode.DryWriting)
        {
            throw new CardInProgressException();
        }

        if (held == CardMode.Proposing)
        {
            throw new LinksInProgressException();
        }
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

    // Under the lock of the board; the mode of a visible write is what the reader calls cardWriting, of a proposal linksWriting.
    private void Take(Entry entry, CardMode mode)
    {
        entry.Mode = mode;
        if (mode is CardMode.Writing or CardMode.Proposing)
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
            if (entry.Mode is CardMode.Writing or CardMode.Proposing)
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
