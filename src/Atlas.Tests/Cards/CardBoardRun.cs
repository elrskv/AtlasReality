using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// One random run of the board without a database (<see cref="CardBoardSequenceTests"/>). The run plays the callers of the board as the
/// product has them - the write of a card or a "more" (reserve, commit, confirm or withdraw), the manual request (read, then decide),
/// the one background service (take, first read, attempt, outcome, complete; rescan and give back at the change of the day) - in a
/// random interleaving, with its own model of the database: the current version of each knowledge, the attempts of the day and a clock
/// that crosses midnight.
/// </summary>
internal sealed class CardBoardRun : IDisposable
{
    private const int TraceLength = 40;

    private readonly Random _random;
    private readonly ManualTimeProvider _clock = new();
    private readonly CardBoard _board;
    private readonly Dictionary<int, (int Version, CardCheck? State)> _seen = [];
    private readonly HashSet<int> _acting = [];
    private readonly int _cap;
    private readonly Star[] _stars;
    private readonly List<Promise> _promises = [];
    private readonly Queue<string> _trace = new();
    private int _attempts;
    private int _nextVersion = 100;
    private DateOnly _day;
    private DateOnly? _refilled;
    private bool _doubt;
    private bool _rescanDue = true;
    private List<QueuedCard>? _scan;
    private VerificationTicket? _ticket;
    private Flight _flight;
    private string? _problem;

    public CardBoardRun(int seed)
    {
        _random = new Random(seed);
        _cap = 1 + (seed % 3);
        _board = new CardBoard(_clock);
        _stars = [.. Enumerable.Range(1, 3 + (seed % 2)).Select(id => new Star(id))];
        _day = Today();
        foreach (Star star in _stars.Where(_ => _random.Next(10) < 6))
        {
            // A card the service wrote before it was started: the database has it, the board has not heard of it.
            star.Commit(++_nextVersion, verified: false);
        }
    }

    private enum Flight
    {
        Taken,
        Attempted,
        Settled,
    }

    /// <summary>
    /// How many times the run confirmed a card that was reserved without a place on a day before the last rescan: the interleaving
    /// "reserved on a full day, midnight, the rescan, then the commit" (GPT, eighth check, finding 2).
    /// </summary>
    public int ConfirmsAfterTheRescanOfTheNextDay { get; private set; }

    /// <summary>How many attempts of the run had a save that broke (GPT, ninth check, finding 1).</summary>
    public int AttemptsNotKnown { get; private set; }

    /// <summary>How many steps the run made between a midnight and the rescan of the new day (GPT, ninth check, finding 2).</summary>
    public int StepsBeforeTheRescan { get; private set; }

    public void Dispose() => _board.Dispose();

    /// <summary>Plays the steps and the drain; the answer is what went wrong, with the last steps, or null.</summary>
    public async Task<string?> PlayAsync(int steps)
    {
        try
        {
            for (int step = 0; step < steps && _problem is null; step++)
            {
                Tick();
                await StepAsync();
                Check();
            }

            if (_problem is null)
            {
                await DrainAsync();
            }
        }
        catch (InvalidOperationException exception)
        {
            _problem = exception.Message;
        }

        return _problem is null ? null : $"cap {_cap}: {_problem}; the last steps: {string.Join(", ", _trace)}";
    }

    private DateOnly Today() => DateOnly.FromDateTime(_clock.GetUtcNow().UtcDateTime);

    // The clock moves; past midnight the attempts of the day are counted anew and the background service owes a rescan.
    private void Tick()
    {
        _clock.Advance(TimeSpan.FromMinutes(_random.Next(16)));
        if (Today() != _day)
        {
            _day = Today();
            _attempts = 0;
            _rescanDue = true;
            Note("midnight");
        }
    }

    private async Task StepAsync()
    {
        Star star = _stars[_random.Next(_stars.Length)];
        Acting(star.Id);
        StepsBeforeTheRescan += _refilled is not null && _refilled != _day ? 1 : 0;
        int roll = _random.Next(100);
        if (roll < 36)
        {
            Write(star, roll);
        }
        else if (roll < 46)
        {
            RequestRead(star);
        }
        else if (roll < 58)
        {
            RequestDecide(star);
        }
        else if (roll < 72)
        {
            await TakeAsync();
        }
        else if (roll < 92)
        {
            FlightStep();
        }
        else if (roll < 97)
        {
            Rescan();
        }
        else
        {
            Abandon();
        }
    }

    // The write of a card or a "more", one step at a time: reserve, commit in the database, then confirm - or roll back, or lose the
    // outcome of a commit that was made.
    private void Write(Star star, int roll)
    {
        if (roll < 10)
        {
            BeginWrite(star);
        }
        else if (roll < 20)
        {
            CommitInDatabase(star);
        }
        else if (roll < 30)
        {
            Confirm(star);
        }
        else if (roll < 34)
        {
            RollBack(star);
        }
        else
        {
            LoseOutcome(star);
        }
    }

    private void BeginWrite(Star star)
    {
        if (star.Draft != 0)
        {
            return;
        }

        star.Draft = ++_nextVersion;
        bool pending = _board.Reserve(star.Id, star.Draft, _attempts, _cap);
        _doubt = false;
        star.DraftDeferredOn = pending ? null : _day;
        Note($"reserve {star.Id}:{star.Draft}={(pending ? "pending" : "deferred")}");
    }

    private void CommitInDatabase(Star star)
    {
        if (star.Draft == 0 || star.DraftCommitted)
        {
            return;
        }

        star.DraftCommitted = true;
        star.Commit(star.Draft, verified: false);
        Note($"commit {star.Id}:{star.Draft}");
    }

    private void Confirm(Star star)
    {
        if (!star.DraftCommitted)
        {
            return;
        }

        _board.Confirm(star.Id, star.Draft);
        Note($"confirm {star.Id}:{star.Draft}");
        if (star.DraftDeferredOn < _refilled)
        {
            ConfirmsAfterTheRescanOfTheNextDay++;
        }

        star.EndWrite();
    }

    private void RollBack(Star star)
    {
        if (star.Draft == 0 || star.DraftCommitted)
        {
            return;
        }

        _board.Withdraw(star.Id, star.Draft);
        Note($"rollback {star.Id}:{star.Draft}");
        star.EndWrite();
    }

    // The commit was made, its confirmation was lost and the database could not tell: the write withdraws a version that is stored.
    private void LoseOutcome(Star star)
    {
        if (!star.DraftCommitted)
        {
            return;
        }

        _board.Withdraw(star.Id, star.Draft);
        Note($"lost {star.Id}:{star.Draft}");
        star.EndWrite();
    }

    // The manual request reads the current version first; the board is asked later, after anything else may have happened.
    private void RequestRead(Star star)
    {
        if (star.Current != 0 && !star.Verified)
        {
            star.Read = (star.Current, _board.Forgets);
        }
    }

    private void RequestDecide(Star star)
    {
        if (star.Read is not { } read)
        {
            return;
        }

        star.Read = null;
        int version = read.Version;
        RequestOutcome outcome = _board.Request(star.Id, version, _attempts, _cap, read.Mark);
        _doubt = false;
        Note($"request {star.Id}:{version}={outcome}");
        if (outcome == RequestOutcome.Stale)
        {
            // The handler reads again; a card that is checked meanwhile ends the request with 200.
            if (star.Verified)
            {
                return;
            }

            version = star.Current;
            outcome = _board.Request(star.Id, version, _attempts, _cap, _board.Forgets);
            Note($"request again {star.Id}:{version}={outcome}");
        }

        Accept(star, version, outcome);
    }

    private void Accept(Star star, int version, RequestOutcome outcome)
    {
        if (outcome == RequestOutcome.Stale)
        {
            Fail($"a fresh read of {star.Id}:{version} was called stale");
        }
        else if (outcome == RequestOutcome.NoRoom)
        {
            if (_board.Places + _attempts < _cap)
            {
                Fail($"the request for {star.Id}:{version} was refused with room left");
            }
        }
        else
        {
            // I2: an accepted request leaves its version queued or in flight.
            if (!_board.Waits(star.Id, version))
            {
                Fail($"the request for {star.Id}:{version} was accepted, yet the version neither waits nor is checked");
            }

            // 202: the version waits or is being checked. A check that has already made its attempt is that run.
            bool running = _ticket == new VerificationTicket(star.Id, version) && _flight == Flight.Attempted;
            _promises.Add(new Promise(star, version) { Ran = running });
        }
    }

    // The background service: a rescan it owes comes before the next card.
    private async Task TakeAsync()
    {
        if (_rescanDue || _scan is not null)
        {
            Rescan();
            return;
        }

        if (_ticket is not null || await _board.TakeAsync(TimeSpan.Zero, CancellationToken.None) is not { } ticket)
        {
            return;
        }

        Note($"take {ticket.KnowledgeId}:{ticket.DescriptionId}");
        Star star = _stars.Single(s => s.Id == ticket.KnowledgeId);
        if (!star.Committed.Contains(ticket.DescriptionId))
        {
            Fail($"the version {ticket.DescriptionId}, never committed, was taken");
        }

        if (_board.Read(star.Id).Checks.Keys.Any(v => v > ticket.DescriptionId && v != star.Draft))
        {
            Fail($"the version {ticket.DescriptionId} was taken while a newer committed one has a state");
        }

        _ticket = ticket;
        _flight = Flight.Taken;
    }

    private void FlightStep()
    {
        if (_ticket is not { } ticket)
        {
            return;
        }

        Star star = _stars.Single(s => s.Id == ticket.KnowledgeId);
        if (_flight == Flight.Taken)
        {
            FirstRead(star, ticket.DescriptionId);
        }
        else if (_flight == Flight.Attempted)
        {
            Outcome(star, ticket.DescriptionId);
        }
        else
        {
            _board.Complete(ticket);
            _ticket = null;
            Note("complete");
        }
    }

    // The first read of the check and, for a version that is still current, the row of its attempt.
    private void FirstRead(Star star, int version)
    {
        if (star.Current > version)
        {
            Superseded(star, version);
            return;
        }

        if (star.Verified)
        {
            _board.Settle(star.Id, version, null);
            _flight = Flight.Settled;
            return;
        }

        if (_attempts >= _cap)
        {
            Fail($"the ticket of {star.Id}:{version} has a place, yet the day is full");
            return;
        }

        // One attempt in twelve: the save of its row breaks. The row is there or not (the answer of the database was lost), the board
        // is told only that it is not known, and the check fails by the exception.
        // The attempt counts the day before it saves its row, and tells the board (TD-46).
        // The count is one transition and the save that breaks is another: the board is looked at between them (TD-51), or room
        // given out rightly by the count would be seen only after the next doubt.
        // The count is one transition and the save that breaks is another: the board is looked at between them (TD-51), or room
        // given out rightly by the count would be seen only after the next doubt.
        _board.Counted(_attempts, _cap);
        _doubt = false;
        Check();
        bool broken = _random.Next(12) == 0;
        bool written = !broken || _random.Next(2) == 0;
        _attempts += written ? 1 : 0;
        foreach (Promise promise in _promises.Where(p => p.Star == star && p.Version == version))
        {
            promise.Ran = true;
        }

        if (broken)
        {
            _board.Doubt(star.Id, version);
            _doubt = true;
            _board.Settle(star.Id, version, CardCheck.Failed);
            Note($"attempt {star.Id}:{version} not known ({(written ? "written" : "not written")})");
            AttemptsNotKnown++;
            _flight = Flight.Settled;
            return;
        }

        _board.Attempted(star.Id, version);
        Note($"attempt {star.Id}:{version}");
        _flight = Flight.Attempted;
    }

    private void Superseded(Star star, int version)
    {
        _board.Superseded(star.Id, version, star.Current);
        Note($"superseded {star.Id}:{version} by {star.Current}");
        _flight = Flight.Settled;
    }

    // The end of the check: its result is written (under the lock of the card, so not while a write is in progress), it failed, or the
    // outcome of its commit stayed unknown.
    private void Outcome(Star star, int version)
    {
        if (star.Current > version)
        {
            Superseded(star, version);
            return;
        }

        if (star.Draft != 0)
        {
            return;
        }

        int roll = _random.Next(100);
        if (roll < 50)
        {
            int written = ++_nextVersion;
            star.Commit(written, verified: true);
            _board.Verified(star.Id, version, written);
            Note($"verified {star.Id}:{version} as {written}");
        }
        else if (roll < 85)
        {
            _board.Settle(star.Id, version, CardCheck.Failed);
            Note($"failed {star.Id}:{version}");
        }
        else
        {
            if (_random.Next(2) == 0)
            {
                star.Commit(++_nextVersion, verified: true);
            }

            _board.Settle(star.Id, version, null);
            Note($"unknown {star.Id}:{version}");
        }

        _flight = Flight.Settled;
    }

    // The service drops a check after its attempt (a stop): the ticket is completed without an outcome.
    private void Abandon()
    {
        if (_ticket is { } ticket && _flight == Flight.Attempted)
        {
            _board.Complete(ticket);
            _ticket = null;
            Note("abandon");
        }
    }

    // The rescan of the background service, in two steps: the read of the database, and the board, later. A card taken on the border
    // of the day and not yet started is given back first.
    private void Rescan()
    {
        if (_scan is { } read)
        {
            int queued = _board.Refill(read, _attempts, _cap);
            _doubt = false;
            _refilled = _day;
            Note($"refill [{string.Join(' ', read.Select(c => $"{c.KnowledgeId}:{c.DescriptionId}"))}]={queued}");
            _scan = null;
            return;
        }

        if (!_rescanDue)
        {
            return;
        }

        if (_ticket is { } ticket)
        {
            if (_flight != Flight.Taken)
            {
                return;
            }

            _board.GiveBack(ticket);
            _ticket = null;
            Note("give back");
        }

        _rescanDue = false;
        _scan = [.. _stars
            .Where(s => s.Current != 0 && !s.Verified)
            .OrderByDescending(s => s.Current)
            .Select(s => new QueuedCard(s.Id, s.Current))];
    }

    // After every step: nothing that can be seen from outside is wrong.
    private void Check()
    {
        // I1: the places taken and the attempts of the day never pass the cap.
        if (_board.Places + _attempts > _cap)
        {
            Fail($"{_board.Places} places and {_attempts} attempts pass the cap");
        }

        foreach (Star star in _stars)
        {
            int unknown = _board.Read(star.Id).Checks.Keys.FirstOrDefault(v => v != star.Draft && !star.Committed.Contains(v));
            if (unknown != 0)
            {
                Fail($"a state is kept for {star.Id}:{unknown}, a version that was rolled back");
            }

            // I6: while the count of the board is sure - the day was rescanned and no attempt since the last count is in doubt - no
            // committed card is deferred while a place of the day is free. (A card whose commit the board has not heard of is still
            // a reserved one, and is not looked at.)
            bool sure = _refilled == _day && !_doubt;
            CardCheck? state = StateOf(star);
            if (sure && _board.Places + _attempts < _cap && star.Current != star.Draft && state == CardCheck.Deferred)
            {
                Fail($"the card {star.Id}:{star.Current} is deferred while a place of the day is free");
            }

            // And while it is not sure, free room is given to nobody: a deferred card becomes pending only by an operation of its
            // own knowledge (a request with its own count, a place handed over inside the knowledge).
            bool given = _seen.TryGetValue(star.Id, out (int Version, CardCheck? State) before)
                && before == (star.Current, CardCheck.Deferred)
                && state == CardCheck.Pending;
            if (given && !sure && !_acting.Contains(star.Id))
            {
                Fail($"the card {star.Id}:{star.Current} was given room while the count of the day is not sure");
            }

            _seen[star.Id] = (star.Current, state);
        }
    }

    // The end of the run: the writes end, the service works until the queue is empty; then every accepted request has run or its
    // version was replaced, and no place is left taken.
    private async Task DrainAsync()
    {
        Note("drain");
        foreach (Star star in _stars)
        {
            star.Read = null;
            Confirm(star);
            RollBack(star);
        }

        // The end of the writes moved the states of all the knowledges at once: the look at "who was given room" starts anew.
        _seen.Clear();
        for (int turn = 0; turn < 1000 && _problem is null; turn++)
        {
            Acting(null);
            if (_ticket is null)
            {
                // A rescan the service owes takes this turn (TakeAsync); the queue is empty only when a real take gave nothing.
                bool rescanning = _rescanDue || _scan is not null;
                await TakeAsync();
                if (_ticket is null && !rescanning)
                {
                    break;
                }
            }
            else
            {
                FlightStep();
            }

            Check();
        }

        if (_problem is not null)
        {
            return;
        }

        if (_promises.FirstOrDefault(p => !p.Ran && p.Star.Current == p.Version && !p.Star.Verified) is { } lost)
        {
            Fail($"the accepted request for {lost.Star.Id}:{lost.Version} never ran");
            return;
        }

        // I5: every place went to a check, to a newer version or back; none is left with nobody to use it.
        if (_board.Places != 0 || _board.Request(99, ++_nextVersion, _cap - 1, _cap) != RequestOutcome.Queued)
        {
            Fail("a place is still taken when nothing waits");
        }
    }

    // The knowledges the step acts for: the one it chose and the one whose check the background service holds.
    private void Acting(int? knowledgeId)
    {
        _acting.Clear();
        foreach (int id in new[] { knowledgeId, _ticket?.KnowledgeId }.OfType<int>())
        {
            _acting.Add(id);
        }
    }

    private CardCheck? StateOf(Star star) =>
        _board.Read(star.Id).Checks.TryGetValue(star.Current, out CardCheck state) ? state : null;

    private void Fail(string problem) => _problem ??= problem;

    private void Note(string step)
    {
        _trace.Enqueue(step);
        if (_trace.Count > TraceLength)
        {
            _trace.Dequeue();
        }
    }

    // A knowledge as the database has it, and the write and the request that are under way for it.
    private sealed class Star(int id)
    {
        public int Id { get; } = id;

        public int Current { get; private set; }

        public bool Verified { get; private set; }

        public HashSet<int> Committed { get; } = [];

        public int Draft { get; set; }

        public bool DraftCommitted { get; set; }

        // The day the version being written was reserved without a place; null when it got one.
        public DateOnly? DraftDeferredOn { get; set; }

        public (int Version, long Mark)? Read { get; set; }

        public void Commit(int version, bool verified)
        {
            Current = version;
            Verified = verified;
            Committed.Add(version);
        }

        public void EndWrite()
        {
            Draft = 0;
            DraftCommitted = false;
            DraftDeferredOn = null;
        }
    }

    // A request that was answered 202 for a version.
    private sealed class Promise(Star star, int version)
    {
        public Star Star { get; } = star;

        public int Version { get; } = version;

        public bool Ran { get; set; }
    }
}
