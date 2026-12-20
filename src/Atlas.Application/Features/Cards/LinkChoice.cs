using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Domain.Reconciling;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// The selection of the links of a card or of "propose links", in this order, with the limit last: the star itself goes, a repeated
/// target goes (the first stays), then the first <c>max</c> of what is left.
/// </summary>
internal static class LinkChoice
{
    /// <summary>Chooses the links; each one that goes is told to <paramref name="onDrop"/> with its reason.</summary>
    /// <param name="star">The knowledge the links start from.</param>
    /// <param name="families">The link families the request listed.</param>
    /// <param name="links">The links as the AI named them.</param>
    /// <param name="targets">What the target of each link resolved to, in the order of <paramref name="links"/>.</param>
    /// <param name="max">The most links to keep.</param>
    /// <param name="onDrop">Told "link to X: reason" for each link left out.</param>
    /// <exception cref="AiBadAnswerException">No link is left.</exception>
    public static List<CardLinkRow> Take(
        int star,
        IReadOnlyList<LinkFamilyInfo> families,
        IReadOnlyList<CardAnswerLink> links,
        IReadOnlyList<Resolution> targets,
        int max,
        Action<string> onDrop)
    {
        var chosen = new List<CardLinkRow>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        for (int i = 0; i < links.Count; i++)
        {
            CardAnswerLink link = links[i];
            Resolution target = targets[i];
            string? why = target.KnowledgeId == star ? "the target is the star itself"
                : !seen.Add(target.KnowledgeId is { } known ? "id:" + known : "new:" + target.Norm) ? "the target repeats"
                : chosen.Count >= max ? $"more than {max} links"
                : null;
            if (why is not null)
            {
                onDrop($"link to {link.To}: {why}");
                continue;
            }

            short family = families.First(f => string.Equals(f.Code, link.Family, StringComparison.OrdinalIgnoreCase)).Id;
            chosen.Add(new CardLinkRow(link, family, target));
        }

        return chosen.Count == 0 ? throw new AiBadAnswerException(MessageKey.AiCardNoLinks.With()) : chosen;
    }
}
