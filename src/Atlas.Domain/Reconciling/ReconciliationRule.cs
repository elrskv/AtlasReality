using Atlas.Domain.Codes;

namespace Atlas.Domain.Reconciling;

/// <summary>
/// The rule that turns names written by the AI into knowledge (spec B001, "Правило сверки"; chosen by the assistant under
/// section 41 with the author's addition on Wikidata aliases, section 58; the author may cancel it). The pure part: what
/// the base holds is read by <c>NameReconciler</c> in Infrastructure.
/// </summary>
public static class ReconciliationRule
{
    /// <summary>Point 1: underscores are spaces, extra spaces go. A name of underscores only stays as written.</summary>
    public static string Clean(string said) =>
        string.Join(' ', said.Replace('_', ' ').Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)) is { Length: > 0 } clean
            ? clean
            : said.Trim();

    /// <summary>Points 2-4: what can be settled from the name alone.</summary>
    public static FirstLook Look(IReadOnlyList<NameMatch> matches)
    {
        // Nothing has the name: the knowledge is created (spec B001, rule point 2).
        if (matches.Count == 0)
        {
            return new FirstLook(ReconciliationOutcome.Created, null, [], false);
        }

        // Articles about the thing; lists and dates only when nothing else has the name.
        var known = matches.Where(m => m.RecordKind is 0 or 4).ToList();
        // The filter keeps article kinds 0 (knowledge) and 4 (short stub); see NameMatch.RecordKind.
        if (known.Count == 0)
        {
            known = [.. matches.Where(m => m.RecordKind is 2 or 3)];
        }
        // Only disambiguation pages have the name: the neighbours of the route have to choose (point 5).
        if (known.Count == 0)
        {
            return new FirstLook(null, null, matches, Disambiguation: true);
        }

        // Exactly one knowledge is titled with the name: that is the answer, whatever else carries it as an alias.
        var titled = known.Where(m => m.IsTitle).ToList();
        if (titled.Count == 1)
        {
            return new FirstLook(ReconciliationOutcome.Found, titled[0].KnowledgeId, [], false);
        }
        // One knowledge, and it has the name as more than a Wikidata alias: a title is found, a redirect is a synonym.
        // A lone alias-only match is left open on purpose: an alias may belong to another sense (section 58).
        if (known is [{ AliasOnly: false } only])
        {
            return new FirstLook(only.IsTitle ? ReconciliationOutcome.Found : ReconciliationOutcome.Synonym, only.KnowledgeId, [], false);
        }

        return new FirstLook(null, null, known, Disambiguation: false);
    }

    /// <summary>
    /// Point 5, first bullet: a knowledge found only by a Wikidata alias stays if a neighbour links to it - an alias may
    /// belong to another sense of the name. Null - nothing is left, a new knowledge is created.
    /// </summary>
    public static IReadOnlyList<NameMatch>? KeepBacked(IReadOnlyList<NameMatch> options, IReadOnlySet<int> linkedFromNeighbours)
    {
        // Alias-only options survive only with backing from the route; the rest are dropped (section 58).
        var kept = options.Where(o => !o.AliasOnly || linkedFromNeighbours.Contains(o.KnowledgeId)).ToList();
        return kept.Count == 0 ? null : kept;
    }

    /// <summary>Point 5, last bullet: more links with the neighbours both ways, then the longer article; the id settles a tie.</summary>
    public static int Choose(IEnumerable<NameScore> scores) => scores
        .OrderByDescending(s => s.Links)
        .ThenByDescending(s => s.TextBytes)
        .ThenBy(s => s.KnowledgeId)
        .First()
        .KnowledgeId;
}
