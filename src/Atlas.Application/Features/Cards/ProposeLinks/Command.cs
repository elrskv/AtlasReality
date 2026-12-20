using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Atlas.Application.Features.Cards.ProposeLinks;

/// <summary>Proposing the links of a knowledge that has none: the AI names the ways onward (spec B004, UC-1).</summary>
/// <param name="Id">The knowledge number; a merged knowledge is the one it went into.</param>
public sealed record Command(int Id) : ICommand<WrittenKnowledgeView>;

/// <summary>
/// Handler of <see cref="Command"/> (plan B004, "Предложить связи"): the AI answers outside any transaction, then a short transaction
/// writes the call and the links, the answer is read in that very transaction, and the commit makes it true.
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
    LinksFinish finish,
    ILogger<Handler> logger) : ICommandHandler<Command, WrittenKnowledgeView>
{
    /// <summary>The most links that are proposed (spec B004, UC-1).</summary>
    private const int MaxLinks = 5;

    /// <summary>Proposes the links, or answers with the ways the knowledge has already.</summary>
    /// <param name="command">Which knowledge.</param>
    /// <param name="ct">The token of the application stopping (the endpoint passes it, section 60).</param>
    /// <exception cref="NotFoundException">There is no such knowledge.</exception>
    /// <exception cref="CardInProgressException">A card of this knowledge is being written.</exception>
    /// <exception cref="LinksInProgressException">Links of this knowledge are being searched for.</exception>
    /// <exception cref="AiBadAnswerException">The AI answered in a wrong form, or no link of the answer is usable.</exception>
    /// <exception cref="AiTimeoutException">The AI or the whole write took too long.</exception>
    public Task<WrittenKnowledgeView> Handle(Command command, CancellationToken ct) =>
        turn.RunLinksAsync(command.Id, (id, token) => ProposeAsync(id, token, ct), ct);

    private async Task<WrittenKnowledgeView> ProposeAsync(int id, CancellationToken ct, CancellationToken stopping)
    {
        // Under the lock: what another request has just written is read again, from the primary database, and the AI is not asked.
        if (await HasOwnWaysAsync(id, ct))
        {
            return await AsItIsAsync(id, ct);
        }

        CardSource source = await sources.ReadAsync(id, ct) ?? throw new NotFoundException(MessageKey.KnowledgeMissing.With(id));
        if (source.Candidates.Count > 0)
        {
            // The rule gives the star its ways: nothing is proposed.
            return await AsItIsAsync(id, ct);
        }

        AiReply reply = await ai.AskAsync(LinksPrompt.For(source), ct);
        LinksAnswer answer = LinksAnswerParser.Parse(reply.Text, [.. source.Families.Select(f => f.Code)], Dropped(id));
        List<CardLinkRow> chosen = await ChooseAsync(id, source, answer, ct);

        await using IWriteTransaction transaction = await transactions.BeginAsync(ct);
        chosen = await SettleNamesAsync(id, source, transaction, chosen, ct);
        LinkKindMap kinds = await rows.LockKindsAsync(transaction, chosen, ct);
        await rows.RetireLiveLinksAsync(id, ct);

        var input = new LinksRowsInput(id, LinksPrompt.Version, reply, answer.Json, chosen);
        AttachedLinks attached = await rows.AttachLinksAsync(input, kinds, ct);
        await db.SaveChangesAsync(ct);
        return await finish.FinishAsync(id, transaction, attached, ct, stopping);
    }

    // A description or a live link of a call for links: the knowledge is not without ways any more.
    private async Task<bool> HasOwnWaysAsync(int id, CancellationToken ct)
    {
        return await db.Descriptions.AnyAsync(d => d.KnowledgeId == id && d.IsCurrent, ct)
            || await db.Links.AnyAsync(
                l => l.FromId == id && l.RetiredAt == null && l.Generation!.Purpose == GenerationPurpose.Links, ct);
    }

    private async Task<WrittenKnowledgeView> AsItIsAsync(int id, CancellationToken ct)
    {
        KnowledgeView existing = await reader.ReadAsync(id, ct)
            ?? throw new NotFoundException(MessageKey.KnowledgeMissing.With(id));
        return WrittenKnowledge.From(existing, dry: false, new HashSet<int>());
    }

    // The names are reconciled in one call (the star is the neighbour of all), a target that was merged is replaced by the knowledge it
    // went into, then the star itself and the repeats go and the first five stay; each one that goes is told in the log.
    private async Task<List<CardLinkRow>> ChooseAsync(int id, CardSource source, LinksAnswer answer, CancellationToken ct)
    {
        IReadOnlyList<Resolution> resolved = await reconciler.ResolveAsync([.. answer.Links.Select(l => l.To)], [id], ct);
        Resolution[] targets = await MergedTargets.FinalAsync(db, [.. resolved], ct);
        return LinkChoice.Take(id, source.Families, answer.Links, targets, MaxLinks, Dropped(id));
    }

    // Under the locks of the new names another request may have made one of them: the resolutions are applied, and the star itself and
    // the repeats are dropped again (a name may turn out to be a knowledge already chosen). The limit is not counted again.
    private async Task<List<CardLinkRow>> SettleNamesAsync(
        int id, CardSource source, IWriteTransaction transaction, List<CardLinkRow> chosen, CancellationToken ct)
    {
        Resolution[] all = [.. chosen.Select(l => l.Target)];
        NamesSettled settled = await settling.LockNewAsync(transaction, all, ct);
        if (ReferenceEquals(settled.Resolutions, all))
        {
            return chosen;
        }

        return LinkChoice.Take(
            id, source.Families, [.. chosen.Select(l => l.Answer)], [.. settled.Resolutions], chosen.Count, Dropped(id));
    }

    private Action<string> Dropped(int id) => reason => LogLinkDropped(logger, id, reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Links of knowledge {KnowledgeId}: {Reason}")]
    private static partial void LogLinkDropped(ILogger logger, int knowledgeId, string reason);
}
