namespace Atlas.Application.Features.Cards.Ai;

/// <summary>The AI's answer to "propose links": the links it chose, and nothing else (spec B004).</summary>
/// <param name="Links">The usable links in the order the AI wrote them; none of them is marked as taken from the list.</param>
/// <param name="Json">The accepted object as text, from the first brace to the last: what <c>generation.raw_output</c> keeps.</param>
internal sealed record LinksAnswer(IReadOnlyList<CardAnswerLink> Links, string Json);
