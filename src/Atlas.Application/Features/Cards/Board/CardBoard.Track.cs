using System.Diagnostics;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards.Board;

/// <content>What the board keeps for the checks of one knowledge, and the check of the invariants.</content>
internal sealed partial class CardBoard
{
    // The stage of the newest committed version, apart from "in flight", which is told by the flight itself.
    private enum Wait
    {
        None,
        Deferred,
        Queued,
        Failed,
    }

    // Under the lock of the board, after every operation of the checks, in a debug build only (the tests run one): the invariants of
    // the summary of the class. A broken one is a defect of the board itself, so it is thrown at once and not lived with.
    [Conditional("DEBUG")]
    private void CheckInvariants()
    {
        var numbers = new HashSet<long>();
        int listed = 0;
        foreach ((int knowledgeId, Track track) in _tracks)
        {
            if (track.Broken(knowledgeId) is { } broken)
            {
                throw new InvalidOperationException($"The board of the cards is broken for the knowledge {knowledgeId}: {broken}.");
            }

            long?[] places = [track.Place, track.Draft?.Place, track.Flight?.Place];
            if (places.Any(p => p is { } number && !numbers.Add(number)))
            {
                throw new InvalidOperationException($"A place of the daily cap has two owners (knowledge {knowledgeId}).");
            }

            if (track.Listed is { } turn)
            {
                listed++;
                if (!_queue.Contains((turn, knowledgeId)))
                {
                    throw new InvalidOperationException($"The queue of the checks lost the knowledge {knowledgeId}.");
                }
            }
        }

        if (numbers.Count != _places || listed != _queue.Count)
        {
            throw new InvalidOperationException(
                $"The board of the cards is broken: {_places} places counted, {numbers.Count} owned; the queue has {_queue.Count}.");
        }

        // I6: free room is never idle while the board is sure of the day.
        if (Sure && _spent + _places < _cap &&_tracks.Values.FirstOrDefault(t => t.Wait == Wait.Deferred) is { } idle)
        {
            throw new InvalidOperationException(
                $"The knowledge {idle.KnowledgeId} is deferred while the day has room: {_spent} attempts, {_places} places, cap {_cap}.");
        }
    }

    // A version that is written and whose commit is not known yet; the place is its own, when it has one.
    private sealed record Draft(int Id, long? Place);

    // A check the background service took: the version, and the place it owns until the row of its attempt is written.
    private sealed class Flight(int version, long? place)
    {
        public int Version { get; } = version;

        public long? Place { get; set; } = place;

        // The save of the row of its attempt broke (Doubt): the place is spent or not, so it is never handed over.
        public bool Doubted { get; set; }
    }

    // The checks of one knowledge.
    private sealed class Track(int knowledgeId)
    {
        public int KnowledgeId { get; } = knowledgeId;

        // The newest committed version the board has heard of; null while only a write is reserved.
        public int? Newest { get; set; }

        // The stage of the newest version, and the place it is queued with: its number is its turn.
        public Wait Wait { get; set; }

        public long? Place { get; set; }

        public Draft? Draft { get; set; }

        public Flight? Flight { get; set; }

        // The version of the ticket the background service holds; it comes back with GiveBack or Complete.
        public int? Ticket { get; set; }

        // The turn the knowledge stands in the queue with; set only by Leave.
        public long? Listed { get; set; }

        // The board had this knowledge at the end of an earlier operation.
        public bool Kept { get; set; }

        public bool Idle => Wait == Wait.None && Draft is null && Flight is null && Ticket is null;

        // The queue is this and nothing else: the newest version is queued, no write is reserved (it would be checked for nothing
        // if the write commits), no flight and no ticket of the knowledge is out.
        public long? Turn => Wait == Wait.Queued && Draft is null && Flight is null && Ticket is null ? Place : null;

        // A reserved version is "pending" with a place of its own, or as the heir of the place of the queued newest version.
        public bool DraftPending => Draft is { } written && (written.Place is not null || Wait == Wait.Queued);

        // What the reader is shown for the newest version; null when it has no state.
        public CardCheck? Shown
        {
            get
            {
                return Wait switch
                {
                    Wait.Queued => CardCheck.Pending,
                    Wait.Deferred => CardCheck.Deferred,
                    Wait.Failed => CardCheck.Failed,
                    _ => Newest is { } newest && Flies(newest) ? CardCheck.Pending : null,
                };
            }
        }

        public bool Flies(int version) => Flight is { } flight && flight.Version == version;

        // What is wrong with the knowledge, if anything (the invariants I2-I5 for one knowledge; I6 is of the whole board).
        public string? Broken(int key)
        {
            if (key != KnowledgeId || Idle)
            {
                return "it is kept without work, or under a wrong number";
            }

            if ((Wait == Wait.Queued) != (Place is not null) || (Wait != Wait.None && Newest is null))
            {
                return "a stage without a version, or a queued version without a place, or a place without a queued version";
            }

            if (Draft is { } written && Newest >= written.Id)
            {
                return "a reserved version is not newer than the newest committed one";
            }

            if (Draft is { Place: not null } && Wait is Wait.Queued or Wait.Deferred)
            {
                return "a reserved version holds a place while the newest version of its knowledge waits";
            }

            if (Flight is { } flight && (Newest is null || flight.Version > Newest || (flight.Version == Newest && Wait != Wait.None)))
            {
                return "a flight of an unknown version, or of a version that also waits";
            }

            return Listed == Turn ? null : "the queue does not follow the stage";
        }
    }
}
