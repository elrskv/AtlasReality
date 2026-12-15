using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Cards.Ai;

/// <summary>A link of the card as the AI named it, before reconciliation.</summary>
/// <param name="To">Title of the target article.</param>
/// <param name="Family">Code of the link family, one of those the request listed.</param>
/// <param name="Kind">How the two are linked, cleaned.</param>
/// <param name="Claim">One sentence that states what links the two.</param>
/// <param name="Status">How firm the claim is; null when the AI wrote none that is valid.</param>
/// <param name="FromList">True when the AI took the target from the candidates (<c>source: "list"</c>), false for its own.</param>
internal sealed record CardAnswerLink(string To, string Family, string Kind, string Claim, EpistemicStatus? Status, bool FromList);

/// <summary>The AI's answer for a card: one paragraph and the links it chose.</summary>
/// <param name="Description">The paragraph with its <c>[[...]]</c> marks, in one line.</param>
/// <param name="Links">The usable links in the order the AI wrote them.</param>
/// <param name="Json">The accepted object as text, from the first brace to the last: what <c>generation.raw_output</c> keeps.</param>
/// <param name="Dropped">The reasons of the links that were left out, for the log.</param>
internal sealed record CardAnswer(string Description, IReadOnlyList<CardAnswerLink> Links, string Json, IReadOnlyList<string> Dropped);
