using System.Text;
using System.Text.Json;

namespace Atlas.Application.Common.Ai;

/// <summary>
/// Where the one JSON value of an answer of the AI stands in its text: words or a code fence around it are forgiven, also words with
/// brackets of their own. The reader of the check and the replay of recorded checks find the value by the same rule, so a recorded
/// answer is changed exactly where the reader will read it.
/// <para>
/// The rule of one value: a run of the text that starts with a bracket and is complete JSON is a standalone JSON value, and the answer
/// must have exactly one. Two kinds of bracket runs are words, not values: a run that is not complete JSON (<c>[проверено]</c>,
/// <c>{итог}</c>), and a reference - an array of numbers only or of nothing (<c>[1]</c>, <c>[1, 2]</c>, <c>[]</c>) that stands in a
/// line of words or beside the value. An array of its own, on a line or in a code block, is never a reference, whatever it holds;
/// other arrays of numbers, punctuation and the marks of a code block on its line are not words (<c>[1] [2]</c> are two values).
/// </para>
/// </summary>
public static class AnswerJson
{
    /// <summary>
    /// Finds the first standalone JSON value of the answer. A standalone value is a run that starts with a bracket and is complete
    /// JSON: an object (any, also <c>{}</c>) or an array - except the one kind of array that is a reference of the words: numbers only
    /// or nothing (<c>[1]</c>, <c>[1, 2]</c>, <c>[]</c>), on a line it shares with words or with the value
    /// (<c>Ответ [1]: {...} см. [2]</c>). The same array alone on its line or alone in a code block is a value, and so is an array with
    /// a boolean or a null in it, wherever it stands. Refused: an answer without a standalone value; a value that lies inside a broken
    /// outer structure (an opening bracket before it whose JSON reads on past its start and never closes, such as
    /// <c>{"result":{...},"next":</c>); and an answer with a second standalone value, before or after the first, object or array alike
    /// (<c>{...} ["Утверждение неверно"]</c>, a block with <c>[false]</c> and a block with the object).
    /// </summary>
    /// <param name="text">What the model wrote.</param>
    /// <returns>Where the value stands, or why there is none.</returns>
    public static AnswerJsonSpan Find(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        bool bracket = false;
        int reach = -1;
        AnswerJsonSpan? found = null;
        for (int start = NextBracket(text, -1); start >= 0; start = NextBracket(text, start))
        {
            bracket = true;
            if (found is { } value && start < value.End)
            {
                // Inside the value: its own brackets and those of its strings.
                continue;
            }

            (int end, bool complete) = ReadFrom(text, start);
            if (!complete)
            {
                reach = Math.Max(reach, end);
                continue;
            }

            if (!Standalone(text, start, end))
            {
                // A reference of the words: complete, numbers only, and with no bracket inside it.
                continue;
            }

            if (found is not null)
            {
                return AnswerJsonSpan.Refused("the answer has more than one JSON value");
            }

            if (start < reach)
            {
                return AnswerJsonSpan.Refused("the JSON object is cut out of a broken structure");
            }

            found = new AnswerJsonSpan(start, end - start, null);
        }

        return found ?? AnswerJsonSpan.Refused(bracket ? "the answer is not JSON" : "the answer has no JSON object");
    }

    // How far the JSON that starts at the bracket reads: to the end of the value when it is complete, else to the end of the last token
    // that was valid (a bracket of the words reads one token, a cut structure reads to the end of the text).
    private static (int End, bool Complete) ReadFrom(string text, int start)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(text[start..]);
        var reader = new Utf8JsonReader(bytes);
        long valid = 0;
        try
        {
            while (reader.Read())
            {
                valid = reader.BytesConsumed;
                if (reader.CurrentDepth == 0 && reader.TokenType is JsonTokenType.EndObject or JsonTokenType.EndArray)
                {
                    return (start + Encoding.UTF8.GetCharCount(bytes, 0, (int)valid), true);
                }
            }
        }
        catch (JsonException)
        {
            // The JSON stops being JSON here: a bracket of the words, or a broken structure.
        }

        return (start + Encoding.UTF8.GetCharCount(bytes, 0, (int)valid), false);
    }

    // A complete run is a value of its own unless it is a reference of the words: an array of numbers only, or an empty one, that
    // shares its line with words or with an object. An object, an array with anything but numbers in it (a string, an object, an array, a
    // boolean, a null) and an array that stands alone on its line or in a code block of its own are values.
    private static bool Standalone(string text, int start, int end)
    {
        if (text[start] == '{')
        {
            return true;
        }

        return !Numbers(text, start, end) || !InProse(text, start, end);
    }

    private static bool Numbers(string text, int start, int end)
    {
        using var document = JsonDocument.Parse(text.AsMemory(start, end - start));
        return document.RootElement.EnumerateArray().All(e => e.ValueKind == JsonValueKind.Number);
    }

    // The run has company on its line: words, or the value of the answer. The mark of a code block and its language are not company,
    // so an array that is the whole content of a block, also of a one-line block, stands alone. Nor are other arrays of numbers and
    // punctuation: "[1] [2]" on a line or in a block of their own are two values, not two references of each other.
    private static bool InProse(string text, int start, int end)
    {
        int lineStart = start == 0 ? 0 : text.LastIndexOf('\n', start - 1) + 1;
        int lineEnd = text.IndexOf('\n', end);
        int afterFence = start - WithoutFence(text.AsSpan(lineStart, start - lineStart)).Length;
        return Company(text, afterFence, start) || Company(text, end, lineEnd < 0 ? text.Length : lineEnd);
    }

    // A part of a line has a word in it - a letter or a digit outside any array of numbers - or a brace of an object.
    private static bool Company(string text, int from, int to)
    {
        int at = from;
        while (at < to)
        {
            char mark = text[at];
            if (char.IsLetterOrDigit(mark) || mark is '{' or '}')
            {
                return true;
            }

            (int end, bool complete) = mark == '[' ? ReadFrom(text, at) : (at, false);
            at = complete && Numbers(text, at, end) ? end : at + 1;
        }

        return false;
    }

    // The start of a line without the mark that opens a code block and the name of its language.
    private static ReadOnlySpan<char> WithoutFence(ReadOnlySpan<char> before)
    {
        before = before.TrimStart();
        if (!before.StartsWith("```", StringComparison.Ordinal))
        {
            return before;
        }

        before = before.TrimStart('`');
        int language = 0;
        while (language < before.Length && char.IsLetterOrDigit(before[language]))
        {
            language++;
        }

        return before[language..];
    }

    private static int NextBracket(string text, int after)
    {
        int next = text.AsSpan(after + 1).IndexOfAny('{', '[');
        return next < 0 ? -1 : after + 1 + next;
    }
}

/// <summary>Where the JSON value of an answer stands, or why it was refused.</summary>
/// <param name="Start">The index of its first character.</param>
/// <param name="Length">Its length in characters.</param>
/// <param name="Problem">Why no value was found; null when one was.</param>
public readonly record struct AnswerJsonSpan(int Start, int Length, string? Problem)
{
    /// <summary>The index after its last character.</summary>
    public int End => Start + Length;

    /// <summary>No value: the reason, for the log.</summary>
    /// <param name="problem">Why.</param>
    public static AnswerJsonSpan Refused(string problem) => new(0, 0, problem);
}
