using System.Globalization;
using System.Text;

namespace Atlas.Application.Common.Input;

/// <summary>Text typed by a person, cleaned once at the entrance (backend standard, section 6).</summary>
internal static class HumanText
{
    /// <summary>
    /// Control characters become spaces, spaces are collapsed, the text is cut to <paramref name="max"/> characters without splitting a
    /// surrogate pair.
    /// </summary>
    public static string Clean(string text, int max)
    {
        var builder = new StringBuilder(Math.Min(text.Length, max));
        // A pending space is written only before the next visible character: no leading or trailing space, runs collapse.
        bool space = false;
        // Runes, not chars: cutting by chars could leave half of a surrogate pair.
        foreach (Rune rune in text.EnumerateRunes())
        {
            // Format characters (zero-width joiners, direction marks) are invisible and are treated as blanks too.
            bool blank = Rune.IsWhiteSpace(rune) || Rune.GetUnicodeCategory(rune) is UnicodeCategory.Control or UnicodeCategory.Format;
            if (blank)
            {
                space = builder.Length > 0;
                continue;
            }
            if (space)
            {
                if (builder.Length + 1 > max)
                {
                    break;
                }

                builder.Append(' ');
                space = false;
            }
            if (builder.Length + rune.Utf16SequenceLength > max)
            {
                break;
            }

            builder.Append(rune);
        }
        return builder.ToString();
    }
}
