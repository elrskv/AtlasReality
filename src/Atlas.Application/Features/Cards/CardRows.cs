using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Application.Features.Questions;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Cards;

/// <inheritdoc />
internal sealed class CardRows(IAtlasDb db, INameSettling names, ICardSourceReader sources, TimeProvider time) : ICardRows
{
    /// <inheritdoc />
    public async Task<LinkKindMap> LockKindsAsync(
        IWriteTransaction transaction, IReadOnlyCollection<CardLinkRow> links, CancellationToken ct)
    {
        if (links.Count == 0)
        {
            return new LinkKindMap([]);
        }

        // One lock per family and wording (case ignored), all at once and ascending: two cards with the same wording wait for each other,
        // and never in a circle.
        await transaction.LockAllAsync(LinkKindLockKeys.Kind, LinkKindLockKeys.Of(links.Select(l => (l.FamilyId, l.Answer.Kind))), ct);

        // Under the locks, on the same connection: what another card has committed is seen now. The wordings are compared in code, not
        // with lower() in the database, so that the result does not depend on the collation of the database.
        short[] families = [.. links.Select(l => l.FamilyId).Distinct()];
        List<LinkKind> existing = await db.LinkKinds
            .AsNoTracking()
            .Where(k => families.Contains(k.FamilyId))
            .OrderBy(k => k.Id)
            .ToListAsync(ct);
        return new LinkKindMap(existing);
    }

    /// <inheritdoc />
    public async Task<AttachedCard> AttachAsync(CardRowsInput input, LinkKindMap kinds, CancellationToken ct)
    {
        Generation generation = AddGeneration(GenerationPurpose.Card, input.KnowledgeId, input.PromptVersion, input.Reply, input.RawJson);
        var description = new Description
        {
            KnowledgeId = input.KnowledgeId,
            Generation = generation,
            Body = input.Body,
            Verification = Verification.AiCreated,
            IsCurrent = true,
        };
        db.Descriptions.Add(description);

        // A name that stands in a link and in the text, or twice, is one new knowledge: the resolutions go to one call.
        Resolution[] mentions = [.. input.Mentions.DistinctBy(m => m.Said, StringComparer.Ordinal)];
        Resolution[] all = [.. input.Links.Select(l => l.Target), .. mentions];
        IReadOnlyList<Knowledge?> made = names.Materialize(all);

        int[] known = [.. input.Links.Select(l => l.Target.KnowledgeId).OfType<int>().Distinct()];
        IReadOnlySet<int> inArticle = await sources.ArticleLinksAsync(input.KnowledgeId, known, ct);

        var links = new List<AttachedLink>(input.Links.Count);
        for (int i = 0; i < input.Links.Count; i++)
        {
            links.Add(AttachLink(input.KnowledgeId, input.Links[i], made[i], generation, inArticle, kinds));
        }

        var mentioned = new List<Reconciliation>(mentions.Length);
        for (int i = 0; i < mentions.Length; i++)
        {
            Reconciliation row = Reconcile(generation, ReconciliationContext.Description, mentions[i], made[input.Links.Count + i]);
            db.Reconciliations.Add(row);
            mentioned.Add(row);
        }

        return new AttachedCard(generation, description, links, mentioned, [.. made.OfType<Knowledge>().Distinct()]);
    }

    /// <inheritdoc />
    public async Task RetireLiveLinksAsync(int id, CancellationToken ct)
    {
        List<Link> live = await db.Links.Where(l => l.FromId == id && l.RetiredAt == null).ToListAsync(ct);
        if (live.Count == 0)
        {
            return;
        }

        DateTimeOffset now = time.GetUtcNow();
        foreach (Link link in live)
        {
            link.RetiredAt = now;
        }

        await db.SaveChangesAsync(ct);
    }

    /// <inheritdoc />
    public async Task<AttachedLinks> AttachLinksAsync(LinksRowsInput input, LinkKindMap kinds, CancellationToken ct)
    {
        Generation generation = AddGeneration(GenerationPurpose.Links, input.KnowledgeId, input.PromptVersion, input.Reply, input.RawJson);
        IReadOnlyList<Knowledge?> made = names.Materialize([.. input.Links.Select(l => l.Target)]);
        int[] known = [.. input.Links.Select(l => l.Target.KnowledgeId).OfType<int>().Distinct()];
        IReadOnlySet<int> inArticle = await sources.ArticleLinksAsync(input.KnowledgeId, known, ct);

        var links = new List<AttachedLink>(input.Links.Count);
        for (int i = 0; i < input.Links.Count; i++)
        {
            links.Add(AttachLink(input.KnowledgeId, input.Links[i], made[i], generation, inArticle, kinds));
        }

        return new AttachedLinks(generation, links, [.. made.OfType<Knowledge>().Distinct()]);
    }

    private Generation AddGeneration(GenerationPurpose purpose, int knowledgeId, string promptVersion, AiReply reply, string rawJson)
    {
        var generation = new Generation
        {
            Purpose = purpose,
            Model = reply.Model,
            PromptVersion = promptVersion,
            KnowledgeId = knowledgeId,
            DurationMs = reply.DurationMs,
            RawOutput = rawJson,
        };
        db.Generations.Add(generation);
        return generation;
    }

    private AttachedLink AttachLink(
        int star, CardLinkRow row, Knowledge? fresh, Generation generation, IReadOnlySet<int> inArticle, LinkKindMap kinds)
    {
        CardAnswerLink answer = row.Answer;
        var link = new Link
        {
            FromId = star,
            Origin = OriginOf(row, fresh, inArticle),
            Generation = generation,
        };
        if (fresh is null)
        {
            link.ToId = row.Target.KnowledgeId!.Value;
        }
        else
        {
            link.To = fresh;
        }

        LinkKind? kind = kinds.Find(row.FamilyId, answer.Kind);
        if (kind is null)
        {
            // The wording as the AI wrote it (cleaned): the dictionary grows by one kind.
            kind = new LinkKind { FamilyId = row.FamilyId, Label = LinkKindLabel.Clean(answer.Kind) };
            db.LinkKinds.Add(kind);
            kinds.Add(kind);
        }

        // A kind made a moment ago in this card has no number yet: the link holds the row itself, and the number follows at the save.
        if (kind.Id == 0)
        {
            link.Kind = kind;
        }
        else
        {
            link.KindId = kind.Id;
        }

        db.Links.Add(link);
        var claim = new Claim
        {
            Link = link,
            Body = answer.Claim,
            EpistemicStatus = answer.Status,
            Verification = Verification.AiCreated,
            Generation = generation,
        };
        db.Claims.Add(claim);
        Reconciliation reconciliation = Reconcile(generation, ReconciliationContext.Link, row.Target, fresh);
        db.Reconciliations.Add(reconciliation);
        return new AttachedLink(link, claim, reconciliation);
    }

    // The article has the link and the AI took the target from the list: the article. The article has it and the AI named it itself: both.
    // The article does not have it, or the knowledge is new: only the AI.
    private static LinkOrigin OriginOf(CardLinkRow row, Knowledge? fresh, IReadOnlySet<int> inArticle)
    {
        if (fresh is not null || row.Target.KnowledgeId is not { } id || !inArticle.Contains(id))
        {
            return LinkOrigin.Ai;
        }

        return row.Answer.FromList ? LinkOrigin.Article : LinkOrigin.Both;
    }

    private static Reconciliation Reconcile(Generation generation, ReconciliationContext context, Resolution resolution, Knowledge? fresh)
    {
        return new Reconciliation
        {
            Generation = generation,
            Context = context,
            Said = resolution.Said,
            Outcome = resolution.Outcome,
            KnowledgeId = resolution.KnowledgeId,
            Knowledge = fresh,
        };
    }
}
