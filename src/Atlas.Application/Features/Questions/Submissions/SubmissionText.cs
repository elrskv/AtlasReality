using System.Globalization;
using System.Text;

namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>
/// The canonical form of a question text (spec B001 1.3.1, clarification 17; 1.4, scope item 21). One form serves the fingerprint of a
/// submission, the text the AI receives and the text written to the table. The limit does not touch it: only a change of this form
/// changes a fingerprint, and then the version of the fingerprint changes too.
/// </summary>
internal static class SubmissionText
{
    /// <summary>
    /// In this order: a lone surrogate and the noncharacter U+FFFE become U+FFFD; format characters (Cf, zero-width ones too) are
    /// removed; NFC; white space and control characters (Cc) become a space; spaces are collapsed and the ends trimmed. The format
    /// characters go before NFC: a zero-width joiner between a letter and its combining mark would otherwise keep the two from composing.
    /// The length is never cut. U+FFFE is in the first step since B001 1.4: before, a text with it failed with 500, so no stored
    /// fingerprint has it and the version of the fingerprint stays.
    /// </summary>
    /// <param name="text">The text as it came in the request.</param>
    public static string Canonical(string text)
    {
        // A lone surrogate and U+FFFE cannot be normalised (Normalize throws), so they go first.
        string normalised = RemoveFormatCharacters(ReplaceUnnormalisable(text)).Normalize(NormalizationForm.FormC);
        var result = new StringBuilder(normalised.Length);
        bool space = false;
        foreach (Rune rune in normalised.EnumerateRunes())
        {
            if (Rune.GetUnicodeCategory(rune) == UnicodeCategory.Control || Rune.IsWhiteSpace(rune))
            {
                space = true;
                continue;
            }

            if (space && result.Length > 0)
            {
                result.Append(' ');
            }

            space = false;
            result.Append(rune);
        }

        return result.ToString();
    }

    // Invisible, so it must not make two texts that look the same different - a zero-width space inside a word included.
    private static string RemoveFormatCharacters(string text)
    {
        var kept = new StringBuilder(text.Length);
        foreach (Rune rune in text.EnumerateRunes())
        {
            if (Rune.GetUnicodeCategory(rune) != UnicodeCategory.Format)
            {
                kept.Append(rune);
            }
        }

        return kept.ToString();
    }

    // A lone surrogate and U+FFFE: the two kinds of character string.Normalize refuses with ArgumentException.
    private static string ReplaceUnnormalisable(string text)
    {
        StringBuilder? fixedText = null;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            bool pair = char.IsHighSurrogate(c) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]);
            if (pair)
            {
                fixedText?.Append(c).Append(text[i + 1]);
                i++;
            }
            else if (char.IsSurrogate(c) || c == '￾')
            {
                fixedText ??= new StringBuilder(text, 0, i, text.Length);
                fixedText.Append('�');
            }
            else
            {
                fixedText?.Append(c);
            }
        }

        return fixedText?.ToString() ?? text;
    }
}
