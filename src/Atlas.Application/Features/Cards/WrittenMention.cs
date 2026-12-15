namespace Atlas.Application.Features.Cards;

/// <summary>
/// A mention in the answer of a write: the same as <see cref="Atlas.Application.Features.Stars.Mention"/>, but <c>to</c> is null for a
/// knowledge that a trial run only pretended to create.
/// </summary>
/// <param name="Start">Where the piece starts in the words of the card, in UTF-16 units.</param>
/// <param name="Length">How long the piece is, in the same units.</param>
/// <param name="To">The knowledge the piece names; null when a trial run made it up and rolled it back.</param>
public sealed record WrittenMention(int Start, int Length, int? To);
