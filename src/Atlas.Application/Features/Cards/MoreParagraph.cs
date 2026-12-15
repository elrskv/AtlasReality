using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards;

/// <summary>Fits the paragraph of "more" to the length of the card it continues (spec B003, "Ещё", step 4).</summary>
internal static class MoreParagraph
{
    /// <summary>
    /// The paragraph as it is when its words (without the marks) are no longer than <paramref name="maxLength"/>; otherwise cut at the
    /// end of the last sentence that fits and keeps every mark closed. A sentence ends with <c>.</c>, <c>!</c>, <c>?</c> or
    /// <c>…</c> before white space or the end. Null when not even the first sentence fits.
    /// </summary>
    /// <param name="paragraph">The paragraph with its marks, balanced.</param>
    /// <param name="maxLength">The length of the words of the card so far, marks not counted.</param>
    public static string? Fit(string paragraph, int maxLength)
    {
        if (CardText.ForDisplay(paragraph).Length <= maxLength)
        {
            return paragraph;
        }

        string? best = null;
        for (int i = 0; i < paragraph.Length; i++)
        {
            if (paragraph[i] is not ('.' or '!' or '?' or '…') || (i + 1 < paragraph.Length && !char.IsWhiteSpace(paragraph[i + 1])))
            {
                continue;
            }

            string prefix = paragraph[..(i + 1)];
            if (CardText.ForDisplay(prefix).Length <= maxLength && CardText.IsBalanced(prefix))
            {
                best = prefix;
            }
        }

        return best;
    }
}
