using System.Text;
using System.Text.Json;

namespace Atlas.Application.Common.Ai;

/// <summary>
/// Where the one JSON value of an answer of the AI stands in its text: words or a code fence around it are forgiven, also words with
/// brackets of their own. The reader of the check and the replay of recorded checks find the value by the same rule, so a recorded
/// answer is changed exactly where the reader will read it.
/// </summary>
public static class AnswerJson
{
    /// <summary>
    /// Finds the first value that starts with a bracket of either kind and is complete JSON. Refused: an answer without such a value; a
    /// value that lies inside a broken outer structure (an opening bracket before it whose JSON reads on past its start and never
    /// closes, such as <c>{"result":{...},"next":</c>); and an answer with a second JSON object after the value. An array after the
    /// value is words (<c>Готово [1].</c>).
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
            if (found is not null)
            {
                if (complete && text[start] == '{')
                {
                    return AnswerJsonSpan.Refused("the answer has more than one JSON object");
                }

                continue;
            }

            if (!complete)
            {
                reach = Math.Max(reach, end);
                continue;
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
