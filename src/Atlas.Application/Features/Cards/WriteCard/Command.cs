using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Stars;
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
    CardFinish finish,
    ILogger<Handler> logger) : ICommandHandler<Command, WrittenKnowledgeView>
{
    /// <summary>The most ways a card keeps (spec B003, UC-1).</summary>
    private const int MaxLinks = 6;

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
        Resolution[] targets = await MergedTargets.FinalAsync(db, [.. resolved.Take(answer.Links.Count)], ct);
        // The selection: the star itself goes, a repeated target goes, then the first six; each one that goes is told in the log.
        List<CardLinkRow> chosen = LinkChoice.Take(
            id, source.Families, answer.Links, targets, MaxLinks, reason => LogLinkDropped(logger, id, reason));
        Resolution[] mentions = [.. resolved.Skip(answer.Links.Count)];

        await using IWriteTransaction transaction = await transactions.BeginAsync(ct);
        // The locks of the names come first and the locks of the link kinds after them: one order everywhere (plan, step 7).
        (chosen, mentions) = await SettleNamesAsync(transaction, chosen, mentions, ct);
        LinkKindMap kinds = await rows.LockKindsAsync(transaction, chosen, ct);
        await rows.RetireLiveLinksAsync(id, ct);

        var input = new CardRowsInput(id, CardPrompt.Version, reply, answer.Json, answer.Description, chosen, mentions);
        AttachedCard attached = await rows.AttachAsync(input, kinds, ct);
        await db.SaveChangesAsync(ct);

        // Steps 10-14: the place, the answer read in the transaction, the limit, the commit, the queue.
        return await finish.FinishAsync(id, transaction, attached, ct, stopping);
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

    [LoggerMessage(Level = LogLevel.Warning, Message = "Card of knowledge {KnowledgeId}: {Reason}")]
    private static partial void LogLinkDropped(ILogger logger, int knowledgeId, string reason);
}
