using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Stars;
using Atlas.Domain;
using Atlas.Domain.Reconciling;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Atlas.Application.Features.Cards.WriteCard;

/// <summary>Writing the card of a knowledge: the AI describes it and chooses the ways onward (spec B003, UC-1).</summary>
/// <param name="Id">The knowledge number; a merged knowledge is the one it went into.</param>
public sealed record Command(int Id) : ICommand<WrittenKnowledgeView>;

/// <summary>
/// Handler of <see cref="Command"/> (plan B003, "Написать карточку"): the AI answers outside any transaction, then a short transaction
/// writes the call, the description and the links, the answer is read in that very transaction, and the commit makes it true.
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
    IWrittenKnowledgeReader written,
    IVerificationBudget budget,
    ICheckBoard board,
    ICommitOutcome outcome,
    WriteMode mode,
    TimeProvider time,
    ILogger<Handler> logger) : ICommandHandler<Command, WrittenKnowledgeView>
{
    /// <summary>The most ways a card keeps (spec B003, UC-1).</summary>
    private const int MaxLinks = 6;

    /// <summary>The longest chain of merges that is followed (the reading of a knowledge has the same bound).</summary>
    private const int MaxMergeHops = 8;

    /// <summary>Writes the card, or answers with the one that is written already.</summary>
    /// <param name="command">Which knowledge.</param>
    /// <param name="ct">The token of the application stopping (the endpoint passes it, section 60).</param>
    /// <exception cref="NotFoundException">There is no such knowledge.</exception>
    /// <exception cref="CardInProgressException">A card of this knowledge is being written.</exception>
    /// <exception cref="AiBadAnswerException">The AI answered in a wrong form, or no link of the answer is usable.</exception>
    /// <exception cref="AiTimeoutException">The AI or the whole write took too long.</exception>
    public Task<WrittenKnowledgeView> Handle(Command command, CancellationToken ct) =>
        turn.RunAsync(command.Id, (id, token) => WriteAsync(id, token, ct), ct);

    private async Task<WrittenKnowledgeView> WriteAsync(int id, CancellationToken ct, CancellationToken stopping)
    {
        // Under the lock: a card another request has just written is read again, from the primary database, and the AI is not asked.
        if (await db.Descriptions.AnyAsync(d => d.KnowledgeId == id && d.IsCurrent, ct))
        {
            KnowledgeView existing = await reader.ReadAsync(id, ct)
                ?? throw new NotFoundException(MessageKey.KnowledgeMissing.With(id));
            return WrittenKnowledge.From(existing, dry: false, new HashSet<int>());
        }

        CardSource source = await sources.ReadAsync(id, ct) ?? throw new NotFoundException(MessageKey.KnowledgeMissing.With(id));
        AiReply reply = await ai.AskAsync(CardPrompt.For(source), ct);
        CardAnswer answer = CardAnswerParser.Parse(reply.Text, [.. source.Families.Select(f => f.Code)]);
        foreach (string dropped in answer.Dropped)
        {
            LogLinkDropped(logger, id, dropped);
        }

        // One call for the targets and the marked names: the star is the neighbour of all, the rest are neighbours of each other.
        string[] mentionNames = [.. CardText.Read(answer.Description).Mentions.Select(m => m.Target).Distinct(StringComparer.Ordinal)];
        IReadOnlyList<Resolution> resolved = await reconciler.ResolveAsync(
            [.. answer.Links.Select(l => l.To), .. mentionNames], [id], ct);
        // A target that was merged is replaced by the knowledge it went into, along the whole chain, before the star itself and the
        // repeats are dropped: two names of one knowledge are one way.
        Resolution[] targets = await FinalTargetsAsync([.. resolved.Take(answer.Links.Count)], ct);
        List<CardLinkRow> chosen = Choose(id, source, answer, targets);
        Resolution[] mentions = [.. resolved.Skip(answer.Links.Count)];

        await using IWriteTransaction transaction = await transactions.BeginAsync(ct);
        // The locks of the names come first and the locks of the link kinds after them: one order everywhere (plan, step 7).
        (chosen, mentions) = await SettleNamesAsync(transaction, chosen, mentions, ct);
        LinkKindMap kinds = await rows.LockKindsAsync(transaction, chosen, ct);
        await RetireTracesAsync(id, ct);

        var input = new CardRowsInput(id, CardPrompt.Version, reply, answer.Json, answer.Description, chosen, mentions);
        AttachedCard attached = await rows.AttachAsync(input, kinds, ct);
        await db.SaveChangesAsync(ct);

        int descriptionId = attached.Description.Id;
        WrittenKnowledgeView view = await ReadAnswerAsync(id, attached, ct);
        await CommitAsync(transaction, descriptionId, stopping);
        if (!mode.IsDry)
        {
            board.Confirm(id, descriptionId);
        }

        return view;
    }

    // The answer is what the writing transaction sees, so it is the same projection as GET. From this point, until the commit is known,
    // any way out takes the state of the version back: the transaction is rolled back for certain, the commit has not begun.
    private async Task<WrittenKnowledgeView> ReadAnswerAsync(int id, AttachedCard attached, CancellationToken ct)
    {
        int descriptionId = attached.Description.Id;
        try
        {
            if (!mode.IsDry)
            {
                await budget.ReserveAsync(id, descriptionId, ct);
            }

            KnowledgeView read = await written.ReadAsync(id, mode.IsDry ? attached.Generation.Id : null, ct);
            IReadOnlySet<int> rolledBack = mode.IsDry ? new HashSet<int>(attached.Created.Select(k => k.Id)) : new HashSet<int>();
            WrittenKnowledgeView view = WrittenKnowledge.From(read, mode.IsDry, rolledBack);
            // The last point where the limit may still cancel the write (inside the guard, so the place is given back);
            // the commit that has begun is never cancelled.
            ct.ThrowIfCancellationRequested();
            return view;
        }
        catch
        {
            board.Withdraw(descriptionId);
            throw;
        }
    }

    // A lost confirmation is not a failure: the primary database is asked, and a card that it has is a stored card. When it has not,
    // or cannot say, the state goes and the request fails.
    private async Task CommitAsync(IWriteTransaction transaction, int descriptionId, CancellationToken stopping)
    {
        try
        {
            await transaction.CommitAsync(CancellationToken.None);
        }
        catch (CommitOutcomeUnknownException)
        {
            bool stored;
            try
            {
                stored = await outcome.DescriptionExistsAsync(descriptionId, stopping);
            }
            catch
            {
                board.Withdraw(descriptionId);
                throw;
            }

            if (!stored)
            {
                board.Withdraw(descriptionId);
                throw;
            }
        }
    }

    // The same rule as the reading of a knowledge: a merged knowledge is the one it went into, followed hop by hop up to the bound.
    private async Task<Resolution[]> FinalTargetsAsync(Resolution[] targets, CancellationToken ct)
    {
        int?[] final = [.. targets.Select(t => t.KnowledgeId)];
        for (int hop = 0; hop < MaxMergeHops; hop++)
        {
            int[] heads = [.. final.OfType<int>().Distinct()];
            Dictionary<int, int> merged = await db.Knowledge
                .AsNoTracking()
                .Where(k => heads.Contains(k.Id) && k.MergedIntoId != null)
                .ToDictionaryAsync(k => k.Id, k => k.MergedIntoId!.Value, ct);
            if (merged.Count == 0)
            {
                break;
            }

            for (int i = 0; i < final.Length; i++)
            {
                if (final[i] is { } head && merged.TryGetValue(head, out int into))
                {
                    final[i] = into;
                }
            }
        }

        return [.. targets.Select((t, i) => final[i] == t.KnowledgeId ? t : t with { KnowledgeId = final[i] })];
    }

    // The selection of the links, in this order, with the limit of six last: the star itself goes, a repeated target goes (the first
    // stays), then the first six of what is left. Each one that goes is told in the log with its reason.
    private List<CardLinkRow> Choose(int id, CardSource source, CardAnswer answer, Resolution[] resolved)
    {
        var chosen = new List<CardLinkRow>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        for (int i = 0; i < answer.Links.Count; i++)
        {
            CardAnswerLink link = answer.Links[i];
            Resolution target = resolved[i];
            string? why = target.KnowledgeId == id ? "the target is the star itself"
                : !seen.Add(target.KnowledgeId is { } known ? "id:" + known : "new:" + target.Norm) ? "the target repeats"
                : chosen.Count >= MaxLinks ? "more than six links"
                : null;
            if (why is not null)
            {
                LogLinkDropped(logger, id, $"link to {link.To}: {why}");
                continue;
            }

            short family = source.Families.First(f => string.Equals(f.Code, link.Family, StringComparison.OrdinalIgnoreCase)).Id;
            chosen.Add(new CardLinkRow(link, family, target));
        }

        return chosen.Count == 0 ? throw new AiBadAnswerException(MessageKey.AiCardNoLinks.With()) : chosen;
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

    // The links a star still holds without a description are traces of the probe: they are retired in this transaction, before the new
    // ones are written, so that their targets are free (spec 1.0.5). The rows stay. Saved alone: EF Core does not promise the order of the
    // commands of one save, and the unique index of the live links must see the retiring first.
    private async Task RetireTracesAsync(int id, CancellationToken ct)
    {
        List<Link> traces = await db.Links.Where(l => l.FromId == id && l.RetiredAt == null).ToListAsync(ct);
        if (traces.Count == 0)
        {
            return;
        }

        DateTimeOffset now = time.GetUtcNow();
        foreach (Link link in traces)
        {
            link.RetiredAt = now;
        }

        await db.SaveChangesAsync(ct);
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Card of knowledge {KnowledgeId}: {Reason}")]
    private static partial void LogLinkDropped(ILogger logger, int knowledgeId, string reason);
}
