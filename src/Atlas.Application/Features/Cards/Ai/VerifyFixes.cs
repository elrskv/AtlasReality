using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards.Ai;

/// <summary>Applies the edits of a check to the text it checked (spec B003, "Второй проход проверки", point 2: when an answer is valid).</summary>
internal static class VerifyFixes
{
    /// <summary>
    /// Applies the edits. Each <c>Find</c> must stand in the searched part exactly once (ordinal comparison), the found pieces must not
    /// overlap, and the result must not be empty and must keep its marks closed. The replacements are made at the places the pieces
    /// have in the original text, from the last to the first, so no place moves.
    /// </summary>
    /// <param name="text">The text that was checked, marks included.</param>
    /// <param name="fixes">The edits.</param>
    /// <param name="scopeStart">
    /// Where the searched part begins: 0 for the whole card; for the part added by "more", the place after the earlier text and the blank
    /// line. What stands before it is kept as it is, and nothing before it is searched.
    /// </param>
    /// <exception cref="BadVerifyAnswerException">An edit finds nothing or finds more than one place, two overlap, or the result is not usable.</exception>
    public static string Apply(string text, IReadOnlyList<TextFix> fixes, int scopeStart = 0)
    {
        var places = new List<(int Start, int Length, string Replace)>();
        foreach (TextFix fix in fixes)
        {
            if (fix.Find.Length == 0)
            {
                throw new BadVerifyAnswerException("an edit has an empty \"find\"");
            }

            int first = text.IndexOf(fix.Find, scopeStart, StringComparison.Ordinal);
            if (first < 0)
            {
                throw new BadVerifyAnswerException($"\"find\" is not in the text: {Shorten(fix.Find)}");
            }

            if (text.IndexOf(fix.Find, first + 1, StringComparison.Ordinal) >= 0)
            {
                throw new BadVerifyAnswerException($"\"find\" is in the text more than once: {Shorten(fix.Find)}");
            }

            places.Add((first, fix.Find.Length, fix.Replace));
        }

        places.Sort((a, b) => a.Start.CompareTo(b.Start));
        for (int i = 1; i < places.Count; i++)
        {
            if (places[i].Start < places[i - 1].Start + places[i - 1].Length)
            {
                throw new BadVerifyAnswerException("two edits overlap");
            }
        }

        string result = text;
        for (int i = places.Count - 1; i >= 0; i--)
        {
            result = string.Concat(result.AsSpan(0, places[i].Start), places[i].Replace, result.AsSpan(places[i].Start + places[i].Length));
        }

        return string.IsNullOrWhiteSpace(result)
            ? throw new BadVerifyAnswerException("the edits leave the text empty")
            : !CardText.IsBalanced(result)
                ? throw new BadVerifyAnswerException("the edits leave the marks of the text unclosed")
                : result;
    }

    private static string Shorten(string text) => text.Length <= 60 ? text : text[..60] + "...";
}
