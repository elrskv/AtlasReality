using System.Text.Json;
using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Cards.Ai;

/// <summary>
/// Strict reading of the answer of a check. All three arrays — <c>fixes</c>, <c>links</c>, <c>corrections</c> — must be there:
/// "everything is right" is said only by the explicit empty three, so an object that answers another question cannot pass for it.
/// Any violation is <see cref="BadVerifyAnswerException"/>.
/// </summary>
internal static class VerifyAnswerParser
{
    /// <summary>Most corrections kept; the rest are dropped, they are only for the reader.</summary>
    public const int MaxCorrections = VerifyCorrections.Max;

    /// <summary>Longest correction kept; a longer one is cut.</summary>
    public const int MaxCorrection = VerifyCorrections.MaxLength;

    /// <summary>Reads the answer.</summary>
    /// <param name="text">What the model wrote; may carry a code fence or words around the JSON object.</param>
    /// <param name="linkIds">The numbers of the links the request gave; a link outside them is a bad answer.</param>
    /// <exception cref="BadVerifyAnswerException">The answer has not the required form.</exception>
    public static VerifyAnswer Parse(string text, IReadOnlyCollection<int> linkIds)
    {
        int start = text.IndexOf('{', StringComparison.Ordinal), end = text.LastIndexOf('}');
        if (start < 0 || end <= start)
        {
            throw new BadVerifyAnswerException("the answer has no JSON object");
        }

        // A code fence or a sentence around the object is forgiven; an array that holds the object is not: the root must be the object.
        if (StartsWithArray(text))
        {
            throw new BadVerifyAnswerException("the answer is a JSON array, not an object");
        }

        string json = text[start..(end + 1)];
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(json);
        }
        catch (JsonException e)
        {
            throw new BadVerifyAnswerException("the answer is not JSON", e);
        }

        using (document)
        {
            JsonElement root = document.RootElement;
            List<TextFix> fixes = ReadFixes(Array(root, "fixes"));
            List<VerifyLinkChange> links = ReadLinks(Array(root, "links"), linkIds);
            return new VerifyAnswer(fixes, links, ReadCorrections(Array(root, "corrections")), json);
        }
    }

    // True when the text, after a code fence marker line is taken off, begins with "[".
    private static bool StartsWithArray(string text)
    {
        string body = text.TrimStart();
        if (body.StartsWith("```", StringComparison.Ordinal))
        {
            int lineEnd = body.IndexOf('\n', StringComparison.Ordinal);
            body = lineEnd < 0 ? "" : body[(lineEnd + 1)..].TrimStart();
        }

        return body.StartsWith('[');
    }

    private static JsonElement Array(JsonElement root, string name)
    {
        return root.TryGetProperty(name, out JsonElement value) && value.ValueKind == JsonValueKind.Array
            ? value
            : throw new BadVerifyAnswerException($"the answer has no array \"{name}\"");
    }

    private static List<TextFix> ReadFixes(JsonElement array)
    {
        var fixes = new List<TextFix>();
        foreach (JsonElement item in array.EnumerateArray())
        {
            if (String(item, "find") is not { Length: > 0 } find || String(item, "replace") is not { } replace)
            {
                throw new BadVerifyAnswerException($"fix {fixes.Count + 1} has no \"find\" or no \"replace\"");
            }

            fixes.Add(new TextFix(find, replace));
        }

        return fixes;
    }

    private static List<VerifyLinkChange> ReadLinks(JsonElement array, IReadOnlyCollection<int> linkIds)
    {
        var changes = new List<VerifyLinkChange>();
        foreach (JsonElement item in array.EnumerateArray())
        {
            int number = changes.Count + 1;
            if (item.ValueKind != JsonValueKind.Object || !item.TryGetProperty("id", out JsonElement idElement)
                || idElement.ValueKind != JsonValueKind.Number || !idElement.TryGetInt32(out int id))
            {
                throw new BadVerifyAnswerException($"link change {number} has no numeric \"id\"");
            }

            if (!linkIds.Contains(id))
            {
                throw new BadVerifyAnswerException($"link change {number} names link {id}, which was not given");
            }

            if (changes.Any(c => c.Id == id))
            {
                throw new BadVerifyAnswerException($"link {id} is changed twice");
            }

            switch (String(item, "action"))
            {
                case "drop":
                    changes.Add(new VerifyLinkChange(id, VerifyAction.Drop, null, null));
                    break;
                case "fix":
                    string claim = String(item, "claim")?.Trim() ?? "";
                    if (claim.Length == 0)
                    {
                        throw new BadVerifyAnswerException($"the fix of link {id} has no claim");
                    }

                    changes.Add(new VerifyLinkChange(id, VerifyAction.Fix, claim, Status(String(item, "status"))));
                    break;
                default:
                    throw new BadVerifyAnswerException($"link {id} has an action that is neither \"fix\" nor \"drop\"");
            }
        }

        return changes;
    }

    // Strings only; an empty one is dropped, a long one cut, the rest beyond twenty left out: corrections are for the reader, so
    // they never fail a check that is otherwise good.
    private static List<string> ReadCorrections(JsonElement array)
    {
        var strings = new List<string>();
        foreach (JsonElement item in array.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String)
            {
                throw new BadVerifyAnswerException("a correction is not a string");
            }

            strings.Add(item.GetString()!);
        }

        return VerifyCorrections.Normalise(strings);
    }

    private static string? String(JsonElement element, string property)
    {
        return element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out JsonElement value)
            && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;
    }

    private static EpistemicStatus? Status(string? text)
    {
        return text?.Trim().ToLowerInvariant() switch
        {
            "established" => EpistemicStatus.Established,
            "theory" => EpistemicStatus.Theory,
            "hypothesis" => EpistemicStatus.Hypothesis,
            "interpretation" => EpistemicStatus.Interpretation,
            _ => null,
        };
    }
}
