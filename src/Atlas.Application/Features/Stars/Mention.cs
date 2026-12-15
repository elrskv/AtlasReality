namespace Atlas.Application.Features.Stars;

/// <summary>A piece of the card text that names another knowledge (spec B003, criterion 13).</summary>
/// <param name="Start">Where the piece starts in the words of the card, in UTF-16 units (what <c>String.length</c> counts).</param>
/// <param name="Length">How long the piece is, in the same units.</param>
/// <param name="To">The knowledge the piece names.</param>
/// <example>{ "start": 24, "length": 6, "to": 3110 }</example>
public sealed record Mention(int Start, int Length, int To);
