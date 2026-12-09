using System.Globalization;
using System.Text;

namespace Atlas.Application.Common.Input;

/// <summary>Text typed by a person, cleaned once at the entrance (backend standard, section 6).</summary>
internal static class HumanText
{
    /// <summary>Control characters become spaces, spaces are collapsed, the text is cut to <paramref name="max"/> characters without splitting a surrogate pair.</summary>
    public static string Clean(string text, int max)
    {
        var builder = new StringBuilder(Math.Min(text.Length, max));
        var space = false;
        foreach (var rune in text.EnumerateRunes())
        {
            var blank = Rune.IsWhiteSpace(rune) || Rune.GetUnicodeCategory(rune) is UnicodeCategory.Control or UnicodeCategory.Format;
            if (blank)
            {
                space = builder.Length > 0;
                continue;
            }
            if (space)
            {
                if (builder.Length + 1 > max)
                    break;
                builder.Append(' ');
                space = false;
            }
            if (builder.Length + rune.Utf16SequenceLength > max)
                break;
            builder.Append(rune);
        }
        return builder.ToString();
    }
}
