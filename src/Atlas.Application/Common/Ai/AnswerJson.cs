using System.Text;
using System.Text.Json;

namespace Atlas.Application.Common.Ai;

/// <summary>
/// Where the one JSON object of an answer of the AI stands in its text. The reader of the check and the replay of recorded checks
/// find the object by the same rule, so a recorded answer is changed exactly where the reader will read it.
/// <para>
/// The shape is strict and is read in one pass: <b>words, one JSON object, words</b>, the object optionally inside one code fence
/// (<c>```</c>, with the name of a language or without, opened right before the object and closed right after it). The words on
/// either side hold no brace, no other fence, and no bracket except a reference of digits of the exact form <c>[1]</c> or
/// <c>[1, 2]</c>, and only on a line that also has words: a line with nothing but references is a second JSON value. Words on the
/// other side of the object count only when the object and its fence stand on one line; LF, CRLF and a bare CR end a line. Anything
/// else - a brace in the words, a second object or array, <c>[true]</c>, <c>[]</c>, <c>[проверено]</c>, a block
/// of code of its own, a fence that is not closed - is a bad answer: the check fails and is tried again later. Nothing is
/// guessed: an answer that could be read in two ways is not read.
/// </para>
/// </summary>
public static class AnswerJson
{
    private const string Fence = "```";

    /// <summary>Finds the JSON object of the answer: the first brace of the text opens it, the rest must have the strict shape.</summary>
    /// <param name="text">What the model wrote.</param>
    /// <returns>Where the object stands, or why the answer is refused.</returns>
    public static AnswerJsonSpan Find(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        int start = text.IndexOf('{', StringComparison.Ordinal);
        if (start < 0)
        {
            return AnswerJsonSpan.Refused("the answer has no JSON object");
        }

        if (ObjectEnd(text, start) is not { } end)
        {
            return AnswerJsonSpan.Refused("the answer is not JSON");
        }

        ReadOnlySpan<char> before = text.AsSpan(0, start);
        ReadOnlySpan<char> after = text.AsSpan(end);
        if (OpensFence(ref before) != ClosesFence(ref after))
        {
            return AnswerJsonSpan.Refused("the code fence around the JSON object is not opened and closed");
        }

        // An object that stands on one line, fence and all, shares that line with both sides: words on either side of it make a
        // reference on the other side a reference of words. An object of several lines opens on one line and closes on another,
        // and each side has only its own words.
        bool oneLine = text.AsSpan(before.Length, text.Length - after.Length - before.Length).IndexOfAny('\n', '\r') < 0;
        bool wordsBefore = oneLine && HasLetter(before[(before.LastIndexOfAny('\n', '\r') + 1)..]);
        bool wordsAfter = oneLine && HasLetter(FirstLine(after));
        return Words(before, objectLineLast: true, wordsAfter) && Words(after, objectLineLast: false, wordsBefore)
            ? new AnswerJsonSpan(start, end - start, null)
            : AnswerJsonSpan.Refused("the answer has more than the one JSON object and words around it");
    }

    // A line ends with LF, CRLF or a bare CR alike (CRLF leaves an empty line between, which changes nothing).
    private static ReadOnlySpan<char> FirstLine(ReadOnlySpan<char> words)
    {
        int end = words.IndexOfAny('\n', '\r');
        return end < 0 ? words : words[..end];
    }

    private static bool HasLetter(ReadOnlySpan<char> words)
    {
        foreach (char mark in words)
        {
            if (char.IsLetter(mark))
            {
                return true;
            }
        }

        return false;
    }

    // Where the object that starts at the brace ends; null when it is not complete JSON. The rest of the text is encoded once.
    private static int? ObjectEnd(string text, int start)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(text, start, text.Length - start);
        var reader = new Utf8JsonReader(bytes);
        try
        {
            while (reader.Read())
            {
                if (reader.CurrentDepth == 0 && reader.TokenType == JsonTokenType.EndObject)
                {
                    return start + Encoding.UTF8.GetCharCount(bytes, 0, (int)reader.BytesConsumed);
                }
            }
        }
        catch (JsonException)
        {
            // Not JSON from here on: the object is broken or cut.
        }

        return null;
    }

    // The words before the object end with the mark that opens a code fence and the name of its language: the mark is taken off.
    private static bool OpensFence(ref ReadOnlySpan<char> before)
    {
        ReadOnlySpan<char> words = before.TrimEnd();
        int language = words.Length;
        while (language > 0 && char.IsLetterOrDigit(words[language - 1]))
        {
            language--;
        }

        if (!words[..language].EndsWith(Fence, StringComparison.Ordinal))
        {
            return false;
        }

        before = words[..(language - Fence.Length)];
        return true;
    }

    // The words after the object start with the mark that closes the code fence: the mark is taken off.
    private static bool ClosesFence(ref ReadOnlySpan<char> after)
    {
        ReadOnlySpan<char> words = after.TrimStart();
        if (!words.StartsWith(Fence, StringComparison.Ordinal))
        {
            return false;
        }

        after = words[Fence.Length..];
        return true;
    }

    // The words on one side of the object: no brace, no fence, every bracket is a reference of digits, and every line with a
    // reference has a word (a letter) on it - a reference on a line of its own would be a second JSON value. The line of the
    // object is the last line of the words before it and the first line of the words after it; when the object stands on one
    // line, a word on its other side counts too (beside). A line ends with LF, CRLF or a bare CR.
    private static bool Words(ReadOnlySpan<char> words, bool objectLineLast, bool beside)
    {
        int at = 0;
        bool first = true;
        bool letter = false;
        bool reference = false;
        while (at < words.Length)
        {
            char mark = words[at];
            if (mark is '{' or '}' or ']' || words[at..].StartsWith(Fence, StringComparison.Ordinal))
            {
                return false;
            }

            if (mark is '\n' or '\r')
            {
                if (reference && !letter && !(beside && first && !objectLineLast))
                {
                    return false;
                }

                first = false;
                letter = false;
                reference = false;
            }

            if (mark != '[')
            {
                letter |= char.IsLetter(mark);
                at++;
                continue;
            }

            int length = Reference(words[at..]);
            if (length == 0)
            {
                return false;
            }

            reference = true;
            at += length;
        }

        return !reference || letter || (beside && (first || objectLineLast));
    }

    // The length of the reference the words start with - "[1]", "[1, 2]", "[1,2]": digits, a comma and blanks after it, nothing
    // else - or 0 when it is not one.
    private static int Reference(ReadOnlySpan<char> words)
    {
        int at = 1;
        while (true)
        {
            int digits = at;
            while (at < words.Length && char.IsAsciiDigit(words[at]))
            {
                at++;
            }

            if (at == digits || at == words.Length)
            {
                return 0;
            }

            if (words[at] == ']')
            {
                return at + 1;
            }

            if (words[at] != ',')
            {
                return 0;
            }

            at++;
            while (at < words.Length && words[at] == ' ')
            {
                at++;
            }
        }
    }
}

/// <summary>Where the JSON object of an answer stands, or why it was refused.</summary>
/// <param name="Start">The index of its first character.</param>
/// <param name="Length">Its length in characters.</param>
/// <param name="Problem">Why no object was found; null when one was.</param>
public readonly record struct AnswerJsonSpan(int Start, int Length, string? Problem)
{
    /// <summary>The index after its last character.</summary>
    public int End => Start + Length;

    /// <summary>No object: the reason, for the log.</summary>
    /// <param name="problem">Why.</param>
    public static AnswerJsonSpan Refused(string problem) => new(0, 0, problem);
}
