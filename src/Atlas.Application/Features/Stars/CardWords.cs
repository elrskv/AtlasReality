namespace Atlas.Application.Features.Stars;

/// <summary>A card text as it is read: the words without markup and where each mention stands in them.</summary>
/// <param name="Text">The words, links replaced by their labels.</param>
/// <param name="Mentions">The mentions in the order they stand in <paramref name="Text"/>; never overlapping.</param>
public sealed record CardWords(string Text, IReadOnlyList<MentionSpan> Mentions);

/// <summary>One link of the stored text, located in the words: <c>Text.Substring(Start, Length)</c> is what the reader sees.</summary>
/// <param name="Target">The title written as the link target (not yet reconciled with a knowledge).</param>
/// <param name="Start">Start in UTF-16 units of <see cref="CardWords.Text"/>, as JavaScript counts.</param>
/// <param name="Length">Length in UTF-16 units.</param>
public sealed record MentionSpan(string Target, int Start, int Length);
