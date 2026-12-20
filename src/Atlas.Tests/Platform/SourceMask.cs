namespace Atlas.Tests.Platform;

/// <summary>
/// Hides what must not be read as code: comments and preprocessor lines become spaces; strings (plain, verbatim, interpolated, raw)
/// and chars become runs of <c>s</c>. The result has the same length and the same line breaks as the source, so a brace in the
/// result is a real brace and a line with only spaces holds no code.
/// </summary>
internal static class SourceMask
{
    /// <summary>Returns the masked text.</summary>
    public static string Apply(string source)
    {
        char[] result = source.ToCharArray();
        int i = 0;
        while (i < source.Length)
        {
            i = Step(source, result, i);
        }

        return new string(result);
    }

    private static int Step(string s, char[] result, int i)
    {
        char c = s[i];
        if (c == '/' && At(s, i + 1) == '/')
        {
            return Fill(result, i, LineEnd(s, i), ' ');
        }

        if (c == '/' && At(s, i + 1) == '*')
        {
            int close = s.IndexOf("*/", i + 2, StringComparison.Ordinal);
            return Fill(result, i, close < 0 ? s.Length : close + 2, ' ');
        }

        if (c == '#' && OnlyWhiteSpaceBefore(s, i))
        {
            return Fill(result, i, LineEnd(s, i), ' ');
        }

        if (c == '"')
        {
            return Fill(result, i, StringEnd(s, i), 's');
        }

        return c == '\'' ? Fill(result, i, CharEnd(s, i), 's') : i + 1;
    }

    // Fills the range with the filler, keeps the line breaks, and returns the end of the range.
    private static int Fill(char[] result, int from, int to, char filler)
    {
        for (int i = from; i < to && i < result.Length; i++)
        {
            if (result[i] != '\n' && result[i] != '\r')
            {
                result[i] = filler;
            }
        }

        return to;
    }

    private static char At(string s, int i) => i >= 0 && i < s.Length ? s[i] : '\0';

    private static int LineEnd(string s, int from)
    {
        int end = s.IndexOf('\n', from);
        return end < 0 ? s.Length : end;
    }

    private static bool OnlyWhiteSpaceBefore(string s, int index)
    {
        for (int i = index - 1; i >= 0 && s[i] != '\n'; i--)
        {
            if (!char.IsWhiteSpace(s[i]))
            {
                return false;
            }
        }

        return true;
    }

    private static int CharEnd(string s, int open)
    {
        int i = open + 1;
        i += At(s, i) == '\\' ? 2 : 0;
        while (i < s.Length && s[i] != '\'' && s[i] != '\n')
        {
            i++;
        }

        return i + 1;
    }

    // The index after the closing quote of the string whose opening quote is at the given index.
    private static int StringEnd(string s, int open)
    {
        int dollars = 0;
        bool verbatim = false;
        for (int k = open - 1; k >= 0 && (s[k] == '$' || s[k] == '@'); k--)
        {
            dollars += s[k] == '$' ? 1 : 0;
            verbatim |= s[k] == '@';
        }

        int quotes = QuoteRun(s, open);
        if (verbatim)
        {
            return VerbatimEnd(s, open, dollars);
        }

        return quotes >= 3 ? RawEnd(s, open, quotes, dollars) : PlainEnd(s, open, dollars);
    }

    private static int QuoteRun(string s, int from)
    {
        int n = 0;
        while (At(s, from + n) == '"')
        {
            n++;
        }

        return n;
    }

    private static int PlainEnd(string s, int open, int dollars)
    {
        int i = open + 1;
        while (i < s.Length && s[i] != '"' && s[i] != '\n')
        {
            if (s[i] == '\\')
            {
                i += 2;
            }
            else if (s[i] == '{' && dollars > 0)
            {
                i = At(s, i + 1) == '{' ? i + 2 : HoleEnd(s, i + 1);
            }
            else
            {
                i++;
            }
        }

        return i + 1;
    }

    private static int VerbatimEnd(string s, int open, int dollars)
    {
        int i = open + 1;
        while (i < s.Length)
        {
            if (s[i] == '"' && At(s, i + 1) == '"')
            {
                i += 2;
            }
            else if (s[i] == '"')
            {
                break;
            }
            else if (s[i] == '{' && dollars > 0)
            {
                i = At(s, i + 1) == '{' ? i + 2 : HoleEnd(s, i + 1);
            }
            else
            {
                i++;
            }
        }

        return i + 1;
    }

    // A raw string is closed by a run of at least as many quotes as opened it; with N dollar signs a hole is N braces.
    private static int RawEnd(string s, int open, int quotes, int dollars)
    {
        int i = open + quotes;
        while (i < s.Length)
        {
            if (s[i] == '"')
            {
                int run = QuoteRun(s, i);
                if (run >= quotes)
                {
                    return i + quotes;
                }

                i += run;
            }
            else if (s[i] == '{' && dollars > 0)
            {
                int run = BraceRun(s, i);
                i = run >= dollars ? HoleEnd(s, i + run) + dollars - 1 : i + run;
            }
            else
            {
                i++;
            }
        }

        return i;
    }

    private static int BraceRun(string s, int from)
    {
        int n = 0;
        while (At(s, from + n) == '{')
        {
            n++;
        }

        return n;
    }

    // The index after the comment that starts at the given index: a line comment stops before the line break.
    private static int CommentEnd(string s, int from)
    {
        if (s[from + 1] == '/')
        {
            return LineEnd(s, from);
        }

        int close = s.IndexOf("*/", from + 2, StringComparison.Ordinal);
        return close < 0 ? s.Length : close + 2;
    }

    // Follows the nesting of the expression part of a hole at the character i; the last element tells that the format starts.
    private static (int Nested, int Ternary, bool Format) Track(string s, int i, int depth, int nested, int ternary)
    {
        char c = s[i];
        if (c is '(' or '[')
        {
            return (nested + 1, ternary, false);
        }

        if (c is ')' or ']')
        {
            return (nested - 1, ternary, false);
        }

        if (depth != 1 || nested != 0)
        {
            return (nested, ternary, false);
        }

        if (c == '?' && At(s, i + 1) is not ('.' or '?' or '['))
        {
            return (nested, ternary + 1, false);
        }

        return c == ':' ? (nested, Math.Max(0, ternary - 1), ternary == 0) : (nested, ternary, false);
    }

    // Skips an interpolation hole and returns the index after its closing brace. The expression part (before the top-level ":"
    // that starts the format) may hold strings, chars and comments; the format part is plain text, so a quote or "//" in it is
    // not code. A ":" inside parentheses or brackets, of a "?:" or of "::" does not start the format.
    private static int HoleEnd(string s, int from)
    {
        int depth = 1;
        int nested = 0;
        int ternary = 0;
        bool format = false;
        int i = from;
        while (i < s.Length)
        {
            char c = s[i];
            if (!format && c is '"' or '\'')
            {
                i = c == '"' ? StringEnd(s, i) : CharEnd(s, i);
                continue;
            }

            if (!format && c == '/' && (At(s, i + 1) == '/' || At(s, i + 1) == '*'))
            {
                i = CommentEnd(s, i);
                continue;
            }

            if (!format && c == ':' && At(s, i + 1) == ':')
            {
                i += 2;
                continue;
            }

            if (!format)
            {
                (nested, ternary, format) = Track(s, i, depth, nested, ternary);
            }

            depth += c == '{' ? 1 : c == '}' ? -1 : 0;
            i++;
            if (depth == 0)
            {
                return i;
            }
        }

        return i;
    }
}
