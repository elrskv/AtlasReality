using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards.Board;

/// <content>The operations of the checks: every one is a transition of the table in the summary of the class.</content>
internal sealed partial class CardBoard
{
    /// <inheritdoc />
    public long Forgets
    {
        get
        {
            lock (_gate)
            {
                return _forgets;
            }
        }
    }

    /// <summary>For the tests only: how many places of the daily cap are taken.</summary>
    internal int Places
    {
        get
        {
            lock (_gate)
            {
                return _places;
            }
        }
    }

    /// <summary>For the tests only: whether the board keeps anything at all for the knowledge.</summary>
    /// <param name="knowledgeId">The knowledge.</param>
    internal bool Knows(int knowledgeId)
    {
        lock (_gate)
        {
            return _tracks.ContainsKey(knowledgeId);
        }
    }

    /// <summary>For the tests only: whether the version is queued or in flight, as an accepted request leaves it.</summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version.</param>
    internal bool Waits(int knowledgeId, int descriptionId)
    {
        lock (_gate)
        {
            return _tracks.TryGetValue(knowledgeId, out Track? track)
                && track.Newest == descriptionId
                && (track.Wait == Wait.Queued || track.Flies(descriptionId));
        }
    }

    /// <inheritdoc />
    public bool Reserve(int knowledgeId, int descriptionId, int attemptsToday, int cap)
    {
        lock (_gate)
        {
            Told(attemptsToday, cap);
            Track track = Open(knowledgeId);
            ReserveLocked(track, descriptionId);
            Finish(track);
            return track.Draft is { } written && written.Id == descriptionId && track.DraftPending;
        }
    }

    private void ReserveLocked(Track track, int version)
    {
        // A version that is not newer than the newest known cannot be just written: it gets nothing.
        if (track.Newest >= version)
        {
            return;
        }

        if (track.Draft is { } earlier)
        {
            track.Draft = null;
            if (earlier.Id == version)
            {
                // Asked again for the same version: decided anew, as if for the first time.
                Free(earlier.Place);
            }
            else
            {
                // The lock of the card lets one write in at a time: the earlier one is over, whatever it managed to tell.
                Release(track, earlier.Place);
            }
        }

        // The newest version is queued: this one will take its place over at the commit, and holds it out of the queue until then
        // (Track.Turn), so no place is taken twice and none is moved before the commit is known. When the newest version waits for
        // room, the place taken here is its own at once and this version is its heir the same way (Leave).
        track.Draft = new Draft(version, track.Wait == Wait.Queued ? null : NewPlace());
    }

    /// <inheritdoc />
    public void Withdraw(int knowledgeId, int descriptionId)
    {
        lock (_gate)
        {
            if (!_tracks.TryGetValue(knowledgeId, out Track? track))
            {
                return;
            }

            // A version the board has learnt as committed (a request, a rescan or a check read it as current) is not reserved any
            // more: it stays, whatever its write could not find out.
            if (track.Draft is { } written && written.Id == descriptionId)
            {
                track.Draft = null;
                Release(track, written.Place);
            }

            Finish(track);
        }
    }

    /// <inheritdoc />
    public CardCheck? Confirm(int knowledgeId, int descriptionId)
    {
        lock (_gate)
        {
            Track track = Open(knowledgeId);
            Learn(track, descriptionId);
            Finish(track);
            return track.Newest == descriptionId ? track.Shown : null;
        }
    }

    /// <inheritdoc />
    public RequestOutcome Request(int knowledgeId, int descriptionId, int attemptsToday, int cap, long? seen = null)
    {
        lock (_gate)
        {
            Told(attemptsToday, cap);
            Track track = Open(knowledgeId);
            RequestOutcome outcome = RequestLocked(track, descriptionId, seen);
            Finish(track);
            return outcome;
        }
    }

    private RequestOutcome RequestLocked(Track track, int version, long? seen)
    {
        // A request that read the version before a newer one was learnt must not put the old version in the place of the new.
        if (track.Newest > version)
        {
            return RequestOutcome.Stale;
        }

        // The board forgot some knowledge after the read: if it was this one, a check may have replaced the version read and the board
        // no longer knows the newer one. The read is made again.
        if (track.Newest is null && seen is { } mark && mark != _forgets)
        {
            return RequestOutcome.Stale;
        }

        // The request read the version as current, so it is committed: a reserved version is confirmed by this.
        Learn(track, version);
        if (track.Wait == Wait.Queued || track.Flies(version))
        {
            return RequestOutcome.AlreadyQueued;
        }

        // A version that is being written for the knowledge may hold a place already: the knowledge needs no second one. The version
        // asked for takes it and the written one is its heir (I5), whatever the room of the day.
        if (track.Draft is { Place: { } reserved } written)
        {
            track.Draft = written with { Place = null };
            track.Place = reserved;
        }
        else if (NewPlace() is { } place)
        {
            track.Place = place;
        }
        else
        {
            return RequestOutcome.NoRoom;
        }

        track.Wait = Wait.Queued;
        return RequestOutcome.Queued;
    }

    /// <inheritdoc />
    public void Superseded(int knowledgeId, int descriptionId, int currentId)
    {
        lock (_gate)
        {
            // The current version is learnt before the place of the checked one goes, so that the place is handed to it when it waits
            // for room, even before its own write has confirmed it.
            Track track = Open(knowledgeId);
            Learn(track, currentId);
            End(track, descriptionId, null);
            Finish(track);
        }
    }

    /// <inheritdoc />
    public void Attempted(int knowledgeId, int descriptionId)
    {
        lock (_gate)
        {
            // One more attempt of the day than the board was told.
            _spent++;
            if (!_tracks.TryGetValue(knowledgeId, out Track? track))
            {
                return;
            }

            ProveCommitted(track, descriptionId);
            if (track.Flight is { } flight && flight.Version == descriptionId)
            {
                // The row of the attempt counts from now: the place is spent, not handed over.
                Free(flight.Place);
                flight.Place = null;
            }
            else if (track.Flight is null && track.Newest == descriptionId && track.Wait == Wait.Queued)
            {
                // A check sent without a ticket (the tests do it): the version is in flight from now, its place spent the same way.
                Free(track.Place);
                track.Place = null;
                track.Wait = Wait.None;
                track.Flight = new Flight(descriptionId, null);
            }

            Finish(track);
        }
    }

    /// <inheritdoc />
    public void Doubt(int knowledgeId, int descriptionId)
    {
        lock (_gate)
        {
            _counted = false;

            // The doubt is of this flight, and a count that comes before the check ends does not take it off (End).
            if (_tracks.TryGetValue(knowledgeId, out Track? track) && track.Flight is { } flight && flight.Version == descriptionId)
            {
                flight.Doubted = true;
            }
        }
    }

    /// <inheritdoc />
    public void Counted(int attemptsToday, int cap)
    {
        lock (_gate)
        {
            Told(attemptsToday, cap);
            Changed();
        }
    }

    /// <inheritdoc />
    public void Settle(int knowledgeId, int descriptionId, CardCheck? state)
    {
        lock (_gate)
        {
            if (state == CardCheck.Deferred)
            {
                // The check counted the attempts of the day itself and found no room for its own. It knows more than the board, which
                // is not sure of the day until it is told its count again. Without this the place the check gives back would queue
                // the same card at once (I6), and the background service would turn in a circle.
                _counted = false;
            }

            if (_tracks.TryGetValue(knowledgeId, out Track? track))
            {
                End(track, descriptionId, state);
                Finish(track);
            }
        }
    }

    /// <inheritdoc />
    public void Verified(int knowledgeId, int descriptionId, int verifiedId)
    {
        lock (_gate)
        {
            Track track = Open(knowledgeId);
            End(track, descriptionId, null);
            Learn(track, verifiedId);
            Finish(track);
        }
    }

    /// <inheritdoc />
    public int Refill(IReadOnlyList<QueuedCard> newestFirst, int attemptsToday, int cap, DateOnly? day = null)
    {
        lock (_gate)
        {
            // 1. The rescan read the versions some time ago. What it read is committed and is learnt; then each card is the newest
            // version the board knows, and only if that one waits for a check: a replaced version never takes a place.
            Told(attemptsToday, cap);
            _refilled = day ?? Today;
            var read = new HashSet<Track>();
            var waiting = new HashSet<Track>();
            foreach (QueuedCard card in newestFirst)
            {
                Track track = Open(card.KnowledgeId);
                read.Add(track);
                Learn(track, card.DescriptionId);
                if (track.Newest == card.DescriptionId ? track.Shown != CardCheck.Pending : track.Wait is Wait.Deferred or Wait.Failed)
                {
                    waiting.Add(track);
                }
            }

            // 2. They all wait for room now. The room that is left goes to the newest versions first, as they are now, by the rule
            // of every operation (Leave, Fill) - also to a version that is deferred and was not read; the rest wait on.
            foreach (Track track in waiting.Where(t => t.Shown != CardCheck.Pending))
            {
                track.Wait = Wait.Deferred;
            }

            _scanned = true;
            foreach (Track track in read)
            {
                Leave(track);
            }

            Changed();
            return waiting.Count(t => t.Wait == Wait.Queued);
        }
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

    // The first of the queue. The queue holds exactly the versions that may be taken (Leave), so nothing is passed by here.
    private VerificationTicket? TryTake()
    {
        lock (_gate)
        {
            if (_queue.Count == 0)
            {
                return null;
            }

            Track track = _tracks[_queue.Min.KnowledgeId];
            int version = track.Newest ?? throw new InvalidOperationException("A queued knowledge has no version.");
            track.Flight = new Flight(version, track.Place);
            track.Place = null;
            track.Wait = Wait.None;
            track.Ticket = version;
            Finish(track);
            return new VerificationTicket(track.KnowledgeId, version);
        }
    }

    /// <inheritdoc />
    public void GiveBack(VerificationTicket ticket)
    {
        lock (_gate)
        {
            if (!_tracks.TryGetValue(ticket.KnowledgeId, out Track? track))
            {
                return;
            }

            ReturnTicket(track, ticket);
            if (track.Flight is { } flight && flight.Version == ticket.DescriptionId)
            {
                if (flight.Place is not null && track.Newest == ticket.DescriptionId)
                {
                    // Back to the head of the queue with the place it has.
                    track.Flight = null;
                    track.Wait = Wait.Queued;
                    track.Place = --_head;
                }
                else
                {
                    // A replaced version goes no further: its place goes, to the newest version when that one waits for room.
                    End(track, ticket.DescriptionId, flight.Place is null ? CardCheck.Failed : null);
                }
            }

            Finish(track);
        }
    }

    /// <inheritdoc />
    public void Complete(VerificationTicket ticket)
    {
        lock (_gate)
        {
            if (!_tracks.TryGetValue(ticket.KnowledgeId, out Track? track))
            {
                return;
            }

            ReturnTicket(track, ticket);
            if (track.Flies(ticket.DescriptionId))
            {
                // No outcome was recorded (the service stops, or the check could not even start): the check has failed, so that
                // the version is not left "pending" with nobody to check it.
                End(track, ticket.DescriptionId, CardCheck.Failed);
            }

            Finish(track);
        }
    }

    private static void ReturnTicket(Track track, VerificationTicket ticket)
    {
        if (track.Ticket == ticket.DescriptionId)
        {
            track.Ticket = null;
        }
    }

    // Under the lock of the board. The version is committed: when it is newer than the newest known it becomes the newest, as "none",
    // or with what it reserved when it is the version being written. The version before it loses its stage; the place it was queued
    // with is handed on. Its flight, if any, goes on with its own place.
    private void Learn(Track track, int version)
    {
        if (track.Newest >= version)
        {
            return;
        }

        long? left = track.Place;
        Draft? written = track.Draft;
        track.Newest = version;
        track.Wait = Wait.None;
        track.Place = null;
        if (written is not null && written.Id <= version)
        {
            track.Draft = null;
            if (written.Id < version)
            {
                // A write older than a committed version is over.
                Release(track, written.Place);
            }
            else
            {
                // Its own place takes its turn in the queue now, at the commit; an inherited one (below) keeps the turn it had.
                track.Place = written.Place is null ? null : ++_tail;
                track.Wait = written.Place is null ? Wait.Deferred : Wait.Queued;
            }
        }

        Release(track, left);
    }

    // Under the lock of the board. A check runs only for a version it read as current: an operation of a check that names the version
    // being written proves its commit.
    private void ProveCommitted(Track track, int version)
    {
        if (track.Draft is { } written && written.Id == version)
        {
            Learn(track, version);
        }
    }

    // Under the lock of the board. The check of the version is over with the state given (null forgets it). Its flight ends and the
    // place it still has goes: free when the version is the newest, handed to the newest one when the version was replaced. Only the
    // newest version that has a stage gets a state: an outcome never creates one, and never touches a newer version.
    private void End(Track track, int version, CardCheck? state)
    {
        ProveCommitted(track, version);
        bool flew = track.Flies(version);
        if (flew)
        {
            long? place = track.Flight?.Place;
            bool doubted = track.Flight?.Doubted == true;
            track.Flight = null;
            if (track.Newest == version || doubted || !_counted)
            {
                // Also a flight whose own attempt is in doubt, or that ends while another one is: its place may be spent by a row
                // of an attempt, so it is not handed to the newer version, whatever was counted since the doubt; the room there is
                // comes from the count of the database.
                Free(place);
            }
            else
            {
                Release(track, place);
            }
        }

        if (track.Newest != version || (!flew && track.Wait == Wait.None))
        {
            return;
        }

        Free(track.Place);
        track.Place = null;
        track.Wait = state switch
        {
            CardCheck.Failed => Wait.Failed,
            CardCheck.Deferred => Wait.Deferred,
            _ => Wait.None,
        };
    }

    // The local day of the clock of the service, as the budget counts the attempts of a day.
    private DateOnly Today => DateOnly.FromDateTime(time.GetLocalNow().Date);

    // Under the lock of the board. Whether free room may be given out by the count of the board (the summary of the class): the
    // count is fresh - no attempt in doubt since it was read - and the day has had its rescan.
    private bool Sure => _counted && _refilled == Today;

    // Under the lock of the board, first in an operation that comes with the count of the attempts of today, read under the gate of
    // the budget: the operation decides by it, and the board counts on from it while it is sure.
    private void Told(int attemptsToday, int cap)
    {
        _spent = attemptsToday;
        _cap = cap;
        _counted = true;
    }

    // Under the lock of the board. The only way a place is taken: the attempts of today and the places taken are below the cap. The
    // number of the place is its turn in the queue.
    private long? NewPlace()
    {
        if (_spent + _places >= _cap)
        {
            return null;
        }

        _places++;
        return ++_tail;
    }

    // Under the lock of the board, at the end of every operation (I6): while the board is sure of the day and the day has room, it
    // goes to the deferred versions, the newest first. A deferred version next to a reserved one is queued the same way and stays
    // out of the queue until the write ends (Track.Turn); the reserved one is its heir.
    private void Fill()
    {
        if (!Sure)
        {
            return;
        }

        while (_spent + _places < _cap && _tracks.Values.Where(t => t.Wait == Wait.Deferred).MaxBy(t => t.Newest) is { } track)
        {
            track.Wait = Wait.Queued;
            track.Place = NewPlace();
            Leave(track);
        }
    }

    // Under the lock of the board. The place is spent by the row of an attempt, or nobody needs it.
    private void Free(long? place)
    {
        if (place is not null)
        {
            _places--;
        }
    }

    // Under the lock of the board. A place whose owner - a replaced version, its flight, a write that is over - stops owning it goes
    // to the newest version of the same knowledge when that one waits for room, else it is free.
    private void Release(Track track, long? place)
    {
        if (place is null)
        {
            return;
        }

        if (track.Wait == Wait.Deferred)
        {
            track.Wait = Wait.Queued;
            track.Place = place;
        }
        else
        {
            _places--;
        }
    }

    private Track Open(int knowledgeId)
    {
        if (!_tracks.TryGetValue(knowledgeId, out Track? track))
        {
            track = new Track(knowledgeId);
            _tracks[knowledgeId] = track;
        }

        return track;
    }

    private void Finish(Track track)
    {
        Leave(track);
        Changed();
    }

    // Under the lock of the board, at the end of every operation, for each knowledge it touched. The queue follows the stage here and
    // nowhere else; a knowledge without work is forgotten, and that is counted when the board had kept it, so that a request whose
    // read came before reads again (Request).
    private void Leave(Track track)
    {
        // I5: a knowledge holds one place that waits. The place of its reserved version goes to the newest version when that one
        // waits for room, and is free when that one has a place of its own; the reserved version is the heir in both cases.
        if (track.Draft is { Place: { } reserved } written && track.Wait is Wait.Queued or Wait.Deferred)
        {
            track.Draft = written with { Place = null };
            Release(track, reserved);
        }

        long? turn = track.Turn;
        if (track.Listed != turn)
        {
            if (track.Listed is { } old)
            {
                _queue.Remove((old, track.KnowledgeId));
            }

            if (turn is { } now)
            {
                _queue.Add((now, track.KnowledgeId));
                _signal.Release();
            }

            track.Listed = turn;
        }

        if (!track.Idle)
        {
            track.Kept = true;
            return;
        }

        _tracks.Remove(track.KnowledgeId);
        if (track.Kept)
        {
            _forgets++;
        }
    }

    // Under the lock of the board, once at the end of every operation: free room is given out, the readers see a change, a debug
    // build checks the invariants.
    private void Changed()
    {
        Fill();
        _version++;
        CheckInvariants();
    }
}
