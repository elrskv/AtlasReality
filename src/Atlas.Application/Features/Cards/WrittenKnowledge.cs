using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards;

/// <summary>Turns a knowledge read in the writing transaction into the answer of a write (plan B003, decision 4).</summary>
internal static class WrittenKnowledge
{
    /// <summary>
    /// The contract of a write. The write that gave the answer is over, so <c>cardWriting</c> is false. A trial run has no state of the
    /// second pass (<c>check = none</c>), and the knowledge its rolled-back transaction created has no number: <c>to</c> is null.
    /// </summary>
    /// <param name="view">The knowledge read in the writing transaction.</param>
    /// <param name="dry">True for a trial run.</param>
    /// <param name="rolledBack">Numbers of the knowledge the rolled-back transaction created; empty for a real write.</param>
    public static WrittenKnowledgeView From(KnowledgeView view, bool dry, IReadOnlySet<int> rolledBack)
    {
        return new WrittenKnowledgeView(
            view.Id,
            view.Name,
            view.Origin,
            view.Kind,
            view.LargeAreas,
            view.Generality,
            view.AreaNodes,
            view.ArticleStart,
            [.. view.Ways.Select(w => Way(w, rolledBack))],
            view.FogCount,
            view.Card is null ? null : Card(view.Card, dry, rolledBack),
            CardWriting: false,
            view.CardWritingP50Seconds,
            LinksWriting: false,
            dry);
    }

    private static WrittenCardView Card(CardView card, bool dry, IReadOnlySet<int> rolledBack)
    {
        return new WrittenCardView(
            card.Description,
            card.Verification,
            [.. card.Links.Select(w => Way(w, rolledBack))],
            dry ? CardCheck.None : card.Check,
            card.Extended,
            card.Corrections,
            [.. card.Mentions.Select(m => new WrittenMention(m.Start, m.Length, Target(m.To, rolledBack)))]);
    }

    private static WrittenWay Way(Way way, IReadOnlySet<int> rolledBack) =>
        new(Target(way.To, rolledBack), way.Name, way.Kind, way.Family, way.Label, way.Claim, way.Status, way.Confirmed);

    private static int? Target(int id, IReadOnlySet<int> rolledBack) => rolledBack.Contains(id) ? null : id;
}
