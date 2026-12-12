namespace Atlas.Application.Features.Cards.Ai;

/// <summary>The AI's answer for "more": one more paragraph and up to two more links, before the paragraph is fitted and reconciled.</summary>
/// <param name="Paragraph">The paragraph with its <c>[[...]]</c> marks, in one line.</param>
/// <param name="Links">The usable links in the order the AI wrote them; none is allowed.</param>
/// <param name="Json">The accepted object as text, from the first brace to the last: what <c>generation.raw_output</c> keeps.</param>
/// <param name="Dropped">The reasons of the links that were left out, for the log.</param>
internal sealed record MoreAnswer(string Paragraph, IReadOnlyList<CardAnswerLink> Links, string Json, IReadOnlyList<string> Dropped);
