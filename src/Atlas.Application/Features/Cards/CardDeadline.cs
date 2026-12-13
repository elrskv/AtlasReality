namespace Atlas.Application.Features.Cards;

/// <summary>The time that governs the writing of a card and of a "more" (spec B003, "Ошибки"; plan B003, "Написать карточку").</summary>
internal static class CardDeadline
{
    /// <summary>
    /// The whole write, from the moment the request is accepted: the AI gets up to 180 seconds (the gateway holds that), the rest is the
    /// reconciliation and the write. The sky waits longer than this, so the answer comes before it gives up (the same as a question).
    /// </summary>
    public static readonly TimeSpan Total = TimeSpan.FromSeconds(190);

    /// <summary>The pause between two reads of the database while the outcome of a commit is unknown.</summary>
    public static readonly TimeSpan Reread = TimeSpan.FromSeconds(1);
}
