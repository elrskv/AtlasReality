using System.Text;
using System.Text.Json;

namespace Atlas.Application.Common.Ai;

/// <summary>
/// Where the one JSON value of an answer of the AI stands in its text: words or a code fence around it are forgiven, also words with
/// brackets of their own. The reader of the check and the replay of recorded checks find the value by the same rule, so a recorded
/// answer is changed exactly where the reader will read it.
/// <para>
/// The rule of one value: a run of the text that starts with a bracket, is complete JSON and is an object, or an array with at least one
/// element that is an object, an array or a string, is a standalone JSON value; the answer must have exactly one. A complete array of
/// numbers, literals or nothing (<c>[1]</c>, <c>[1, 2]</c>, <c>[]</c>) is a reference of the words, and a bracket run that is not
/// complete JSON (<c>[проверено]</c>, <c>{итог}</c>) is words too.
/// </para>
/// </summary>
public static class AnswerJson
{
    /// <summary>
    /// Finds the first standalone JSON value of the answer. A standalone value is a run that starts with a bracket, is complete JSON
    /// and carries content: an object (any, also <c>{}</c>), or an array with at least one element that is an object, an array or a
    /// string. Any other complete run - an array of numbers, literals or nothing (<c>[1]</c>, <c>[1, 2]</c>, <c>[]</c>) - is a reference
    /// in the words, before or after the value (<c>Ответ [1]: {...} см. [2]</c>). Refused: an answer without a standalone value; a value
    /// that lies inside a broken outer structure (an opening bracket before it whose JSON reads on past its start and never closes, such
    /// as <c>{"result":{...},"next":</c>); and an answer with a second standalone value after the first, object or array alike
    /// (<c>{...} ["Утверждение неверно"]</c>).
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
                // A reference of the words: complete, and with no bracket inside it.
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

    // A complete run carries content when it is an object, or an array with an element that is an object, an array or a string.
    private static bool Standalone(string text, int start, int end)
    {
        if (text[start] == '{')
        {
            return true;
        }

        using var document = JsonDocument.Parse(text.AsMemory(start, end - start));
        return document.RootElement.EnumerateArray()
            .Any(e => e.ValueKind is JsonValueKind.Object or JsonValueKind.Array or JsonValueKind.String);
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
