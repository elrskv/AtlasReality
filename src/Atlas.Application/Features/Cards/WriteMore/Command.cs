using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Stars;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Atlas.Application.Features.Cards.WriteMore;

/// <summary>Extending the card of a knowledge with one more paragraph and up to two more ways (spec B003, UC-5).</summary>
/// <param name="Id">The knowledge number; a merged knowledge is the one it went into.</param>
public sealed record Command(int Id) : ICommand<WrittenKnowledgeView>;

/// <summary>
/// Handler of <see cref="Command"/> (plan B003, "«Ещё»"): the same turn as a card (merge, limit, lock), the AI answers outside any
/// transaction, a short transaction writes the new version of the description and the new links, the end is the card's own.
/// </summary>
internal sealed partial class Handler(
    ICardTurn turn,
    ICardSourceReader sources,
    IAiGateway ai,
    INameReconciler reconciler,
    INameSettling settling,
    ICardRows rows,
    IWriteTransactions transactions,
    IAtlasDb db,
    IKnowledgeReader reader,
    CardFinish finish,
    ILogger<Handler> logger) : ICommandHandler<Command, WrittenKnowledgeView>
{
    /// <summary>The most new ways a "more" adds.</summary>
    private const int MaxNewLinks = 2;

    /// <summary>The most ways a card keeps in all, with the new ones (spec B003, UC-5).</summary>
    private const int MaxLinks = 8;

    /// <summary>Extends the card, or answers with the one that has been extended already.</summary>
    /// <param name="command">Which knowledge.</param>
    /// <param name="ct">The token of the application stopping (the endpoint passes it, section 60).</param>
    /// <exception cref="NotFoundException">There is no such knowledge.</exception>
    /// <exception cref="CardMissingException">The knowledge has no card yet.</exception>
    /// <exception cref="CardInProgressException">A card of this knowledge is being written.</exception>
    /// <exception cref="AiBadAnswerException">The AI answered in a wrong form, or its paragraph is longer than the card.</exception>
    /// <exception cref="AiTimeoutException">The AI or the whole write took too long.</exception>
    public Task<WrittenKnowledgeView> Handle(Command command, CancellationToken ct) =>
        turn.RunAsync(command.Id, (id, token) => WriteAsync(id, token, ct), ct);

    private async Task<WrittenKnowledgeView> WriteAsync(int id, CancellationToken ct, CancellationToken stopping)
    {
        // 1. The card the paragraph continues.
        Description prior = await db.Descriptions
            .Where(d => d.KnowledgeId == id && d.IsCurrent)
            .OrderByDescending(d => d.Id)
            .FirstOrDefaultAsync(ct) ?? throw new CardMissingException();

        // 2. "More" was there already: the card as it is, the AI is not asked.
        if (await db.Descriptions.AnyAsync(d => d.KnowledgeId == id && d.Generation!.PromptVersion!.StartsWith(PromptVersions.More), ct))
        {
            KnowledgeView existing = await reader.ReadAsync(id, ct) ?? throw new NotFoundException(MessageKey.KnowledgeMissing.With(id));
            return WrittenKnowledge.From(existing, dry: false, new HashSet<int>());
        }

        // 3. What the AI is told: the card, the ways it has, the candidates it has not.
        CardSource source = await sources.ReadAsync(id, ct) ?? throw new NotFoundException(MessageKey.KnowledgeMissing.With(id));
        var held = await db.Links
            .AsNoTracking()
            .Where(l => l.FromId == id)
            .OrderBy(l => l.Id)
            .Select(l => new { l.ToId, Live = l.RetiredAt == null, l.To!.Title })
            .ToListAsync(ct);
        // The targets as the reader shows them: one that was merged after the link was made is the knowledge it went into, so a way to
        // it is not a new way, live or withdrawn.
        int[] heldIds = [.. held.Select(l => l.ToId).Distinct()];
        int[] heldFinal = await MergedTargets.FinalIdsAsync(db, heldIds, ct);
        var finalOf = heldIds.Zip(heldFinal).ToDictionary(p => p.First, p => p.Second);
        HashSet<int> linked = [.. heldFinal];
        int[] liveTargets = [.. held.Where(l => l.Live).Select(l => finalOf[l.ToId]).Distinct()];
        int liveRows = held.Count(l => l.Live);
        string[] liveTitles = [.. held.Where(l => l.Live).DistinctBy(l => finalOf[l.ToId]).Select(l => l.Title)];
        Candidate[] candidates = [.. source.Candidates.Where(c => !linked.Contains(c.Id))];

        // 4-5. The AI answers outside any transaction; the paragraph is fitted to the card it continues.
        AiReply reply = await ai.AskAsync(MorePrompt.For(new MoreInput(source, prior.Body, liveTitles, candidates)), ct);
        MoreAnswer answer = MoreAnswerParser.Parse(reply.Text, [.. source.Families.Select(f => f.Code)]);
        foreach (string dropped in answer.Dropped)
        {
            LogLinkDropped(logger, id, dropped);
        }

        string paragraph = MoreParagraph.Fit(answer.Paragraph, CardText.ForDisplay(prior.Body).Length)
            ?? throw new AiBadAnswerException(MessageKey.AiMoreTooLong.With());
        string body = prior.Body + "\n\n" + paragraph;

        // 6. The names of the whole new text: those the card has marked already keep their rows; the others - new in the paragraph, or
        // marked in the old text without a row (a card of the probe) - are reconciled with the targets of the new links in one call, as
        // the check does (spec B003, "Асинхронно", point 3).
        IReadOnlyList<Reconciliation> carried = await PriorMentionsAsync(prior, body, ct);
        string[] fresh = [.. CardText.Read(body).Mentions
            .Select(m => m.Target)
            .Distinct(StringComparer.Ordinal)
            .Where(n => carried.All(r => r.Said.Trim() != n))];
        int[] neighbours = [id, .. liveTargets];
        IReadOnlyList<Resolution> resolved = await reconciler.ResolveAsync([.. answer.Links.Select(l => l.To), .. fresh], neighbours, ct);
        Resolution[] targets = await MergedTargets.FinalAsync(db, [.. resolved.Take(answer.Links.Count)], ct);
        List<CardLinkRow> chosen = Choose(id, source, answer, targets, linked, liveRows);
        Resolution[] mentions = [.. resolved.Skip(answer.Links.Count)];

        // 7-8. The short transaction: the names, the kinds, the old version set aside, the new one written with its links.
        await using IWriteTransaction transaction = await transactions.BeginAsync(ct);
        (chosen, mentions) = await SettleNamesAsync(transaction, chosen, mentions, ct);
        LinkKindMap kinds = await rows.LockKindsAsync(transaction, chosen, ct);
        // Saved alone: the unique index of the current version must see the old one go first.
        prior.IsCurrent = false;
        await db.SaveChangesAsync(ct);

        var input = new CardRowsInput(id, MorePrompt.Version, reply, answer.Json, body, chosen, mentions);
        AttachedCard attached = await rows.AttachAsync(input, kinds, ct);
        AddCarriedMentions(attached.Generation, carried);
        await db.SaveChangesAsync(ct);

        // 9. The place, the answer, the commit and the queue, as the card has them.
        return await finish.FinishAsync(id, transaction, attached, ct, stopping);
    }

    // The rows of the names the card has marked so far, for the names the new text marks (all of the old text, and the new ones that
    // are also in the old one): carried over to the new call without a new reconciliation.
    private async Task<IReadOnlyList<Reconciliation>> PriorMentionsAsync(Description prior, string body, CancellationToken ct)
    {
        string[] named = [.. CardText.Read(body).Mentions.Select(m => m.Target).Distinct(StringComparer.Ordinal)];
        if (named.Length == 0)
        {
            return [];
        }

        List<Reconciliation> found = await db.Reconciliations
            .AsNoTracking()
            .Where(r => r.GenerationId == prior.GenerationId && r.Context == ReconciliationContext.Description)
            .OrderBy(r => r.Id)
            .ToListAsync(ct);
        return [.. found.GroupBy(r => r.Said.Trim()).Where(g => named.Contains(g.Key)).Select(g => g.First())];
    }

    private void AddCarriedMentions(Generation generation, IReadOnlyList<Reconciliation> carried)
    {
        foreach (Reconciliation row in carried)
        {
            db.Reconciliations.Add(new Reconciliation
            {
                Generation = generation,
                Context = ReconciliationContext.Description,
                Said = row.Said,
                Outcome = row.Outcome,
                KnowledgeId = row.KnowledgeId,
            });
        }
    }

    // The selection of the new links, in this order, with the limit last: the star itself goes, a repeated target goes, a target the
    // star has a link to (live or withdrawn) goes; then no more than two, and so that the card has eight ways at most. None is allowed.
    private List<CardLinkRow> Choose(
        int id, CardSource source, MoreAnswer answer, Resolution[] resolved, HashSet<int> linked, int liveRows)
    {
        // The room is counted by the live rows of links the star has, not by their targets: the card keeps eight ways at most.
        int room = Math.Max(0, Math.Min(MaxNewLinks, MaxLinks - liveRows));
        var chosen = new List<CardLinkRow>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        for (int i = 0; i < answer.Links.Count; i++)
        {
            CardAnswerLink link = answer.Links[i];
            Resolution target = resolved[i];
            string? why = target.KnowledgeId == id ? "the target is the star itself"
                : !seen.Add(target.KnowledgeId is { } known ? "id:" + known : "new:" + target.Norm) ? "the target repeats"
                : target.KnowledgeId is { } held && linked.Contains(held) ? "the star has a link to the target already"
                : chosen.Count >= room ? "the card has no room for more ways"
                : null;
            if (why is not null)
            {
                LogLinkDropped(logger, id, $"link to {link.To}: {why}");
                continue;
            }

            short family = source.Families.First(f => string.Equals(f.Code, link.Family, StringComparison.OrdinalIgnoreCase)).Id;
            chosen.Add(new CardLinkRow(link, family, target));
        }

        return chosen;
    }

    // Under the locks of the new names another request may have made one of them: the resolutions are looked at again.
    private async Task<(List<CardLinkRow> Links, Resolution[] Mentions)> SettleNamesAsync(
        IWriteTransaction transaction, List<CardLinkRow> chosen, Resolution[] mentions, CancellationToken ct)
    {
        Resolution[] all = [.. chosen.Select(l => l.Target), .. mentions];
        NamesSettled settled = await settling.LockNewAsync(transaction, all, ct);
        if (ReferenceEquals(settled.Resolutions, all))
        {
            return (chosen, mentions);
        }

        List<CardLinkRow> links = [.. chosen.Select((l, i) => l with { Target = settled.Resolutions[i] })];
        return (links, [.. settled.Resolutions.Skip(chosen.Count)]);
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "More of the card of knowledge {KnowledgeId}: {Reason}")]
    private static partial void LogLinkDropped(ILogger logger, int knowledgeId, string reason);
}
