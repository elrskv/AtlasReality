using System.Text.Json;
using System.Text.RegularExpressions;
using Atlas.Application.Common.Errors;
using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Cards.Ai;

/// <summary>
/// What the readers of the card, "more" and check answers share: the object between the first brace and the last, text limits and the
/// links of a card answer. The answer is untrusted input (backend standard, section 8): a form error is
/// <see cref="AiBadAnswerException"/>, never a crash.
/// </summary>
internal static partial class AnswerReader
{
    public const int MaxDescription = 4000;
    public const int MaxName = 300;
    public const int MaxKind = 100;
    public const int MaxClaim = 1000;

    /// <summary>
    /// Takes the object from the first <c>{</c> to the last <c>}</c> (a code fence or a sentence around it is forgiven), parses it and
    /// gives the reader the root and that text.
    /// </summary>
    /// <param name="text">What the model wrote.</param>
    /// <param name="read">Reads the root; gets the accepted object as text too.</param>
    /// <exception cref="AiBadAnswerException">There is no object, or it is not JSON.</exception>
    public static T WithObject<T>(string text, Func<JsonElement, string, T> read)
    {
        int start = text.IndexOf('{', StringComparison.Ordinal), end = text.LastIndexOf('}');
        if (start < 0 || end <= start)
        {
            throw new AiBadAnswerException(MessageKey.AiNoJsonObject.With());
        }

        string json = text[start..(end + 1)];
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(json);
        }
        catch (JsonException e)
        {
            throw new AiBadAnswerException(MessageKey.AiNotJson.With(), e);
        }

        using (document)
        {
            if (!Storable(document.RootElement))
            {
                throw new AiBadAnswerException(MessageKey.AiNotJson.With());
            }

            return read(document.RootElement, json);
        }
    }

    // The object is stored as jsonb, which refuses a NUL, a lone surrogate and a number out of its range: such an answer is a bad one,
    // never a failed write. A lone surrogate makes GetString throw.
    private static bool Storable(JsonElement element)
    {
        try
        {
            return element.ValueKind switch
            {
                JsonValueKind.String => !element.GetString()!.Contains('\0', StringComparison.Ordinal),
                // Stricter than numeric's own range, and always within it: an answer never needs a number past a double.
                JsonValueKind.Number => element.TryGetDouble(out double number) && double.IsFinite(number),
                JsonValueKind.Array => element.EnumerateArray().All(Storable),
                JsonValueKind.Object => element.EnumerateObject()
                    .All(p => !p.Name.Contains('\0', StringComparison.Ordinal) && Storable(p.Value)),
                _ => true,
            };
        }
        catch (InvalidOperationException)
        {
            return false;
        }
    }

    /// <summary>A string property, trimmed; null when absent, not a string, blank or over the limit.</summary>
    public static string? Text(JsonElement element, string property, int max)
    {
        return element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out JsonElement value)
            && value.ValueKind == JsonValueKind.String && value.GetString()!.Trim() is { Length: > 0 } text && text.Length <= max
            ? text
            : null;
    }

    /// <summary>One paragraph: line breaks, and the spaces around them, become one space; the edges are trimmed.</summary>
    public static string OneParagraph(string text) => LineBreaks().Replace(text, " ").Trim();

    /// <summary>
    /// The links of a card or "more" answer. A link is left out, with its reason in <paramref name="dropped"/>, when it has no target,
    /// its family is not one of the codes, or its kind or claim is empty after cleaning or too long; an invalid status becomes null and
    /// a source other than <c>list</c> is read as the AI's own.
    /// </summary>
    /// <param name="root">The answer object.</param>
    /// <param name="familyCodes">The codes of <c>atlas.link_family</c>.</param>
    /// <param name="dropped">Receives the reason of each link left out.</param>
    public static List<CardAnswerLink> Links(JsonElement root, IReadOnlyCollection<string> familyCodes, List<string> dropped)
    {
        var links = new List<CardAnswerLink>();
        if (!root.TryGetProperty("links", out JsonElement array) || array.ValueKind != JsonValueKind.Array)
        {
            return links;
        }

        int number = 0;
        foreach (JsonElement item in array.EnumerateArray())
        {
            number++;
            if (item.ValueKind != JsonValueKind.Object)
            {
                dropped.Add($"link {number}: not an object");
                continue;
            }

            string? to = Text(item, "to", MaxName);
            string? family = Text(item, "family", MaxName) is { } code
                ? familyCodes.FirstOrDefault(c => string.Equals(c, code, StringComparison.OrdinalIgnoreCase))
                : null;
            string? kind = Text(item, "kind", MaxName) is { } rawKind
                && LinkKindLabel.Clean(rawKind) is { Length: > 0 and <= MaxKind } cleaned
                ? cleaned
                : null;
            string? claim = Text(item, "claim", MaxClaim) is { } rawClaim && LinkKindLabel.Clean(rawClaim) is { Length: > 0 } one
                ? one
                : null;
            string? why = to is null ? "no target"
                : family is null ? "unknown family"
                : kind is null ? "no usable kind"
                : claim is null ? "no usable claim"
                : null;
            if (why is not null)
            {
                dropped.Add($"link {number}{(to is null ? "" : " to " + to)}: {why}");
                continue;
            }

            links.Add(new CardAnswerLink(
                to!, family!, kind!, claim!, Status(Text(item, "status", MaxName)), Text(item, "source", MaxName) is { } s
                && string.Equals(s, "list", StringComparison.OrdinalIgnoreCase)));
        }

        return links;
    }

    private static EpistemicStatus? Status(string? text)
    {
        return text?.ToLowerInvariant() switch
        {
            "established" => EpistemicStatus.Established,
            "theory" => EpistemicStatus.Theory,
            "hypothesis" => EpistemicStatus.Hypothesis,
            "interpretation" => EpistemicStatus.Interpretation,
            _ => null,
        };
    }

    [GeneratedRegex(@"\s*[\r\n]+\s*")]
    private static partial Regex LineBreaks();
}
