namespace Atlas.Application.Features.Cards;

/// <summary>
/// All the background service in <c>Atlas.Api</c> may do with the queue of checks (ADR 0008: no <c>InternalsVisibleTo</c> between the
/// working assemblies, ADR 0011). Only <c>Atlas.Application</c> changes the states and puts cards in the queue.
/// </summary>
public interface IVerificationConsumer
{
    /// <summary>The next card of the queue, waiting for one up to <paramref name="wait"/>; null when the wait ran out.</summary>
    /// <param name="wait">How long to wait for a card when the queue is empty.</param>
    /// <param name="ct">Stops the wait (the service stops).</param>
    Task<VerificationTicket?> TakeAsync(TimeSpan wait, CancellationToken ct);

    /// <summary>
    /// Gives a taken card back to the head of the queue; its place in the cap and its state stay (the day changed). A card whose version
    /// is no longer the newest of its knowledge is not queued again: its place goes, to the newest version when that one waits.
    /// </summary>
    /// <param name="ticket">What <see cref="TakeAsync"/> gave.</param>
    void GiveBack(VerificationTicket ticket);

    /// <summary>
    /// Tells that the taken card is processed: nothing is in flight any more. A card whose check recorded no outcome (the service
    /// stops, or the check could not start) counts as failed, so that it is not left waiting with nobody to check it.
    /// </summary>
    /// <param name="ticket">What <see cref="TakeAsync"/> gave.</param>
    void Complete(VerificationTicket ticket);
}
