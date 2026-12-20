using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Stars;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Atlas.Application.Features.Cards.VerifyCard;

/// <summary>
/// The second pass over one card (spec B003, UC-3): the background service sends it for a ticket of the queue. It is not an address of
/// the API and nobody sees its result: the state is read from the board and the database.
/// </summary>
/// <param name="KnowledgeId">The knowledge whose card is checked.</param>
/// <param name="DescriptionId">The version of the description the place in the daily cap was taken for; not looked up again.</param>
public sealed record Command(int KnowledgeId, int DescriptionId) : ICommand<Unit>;

/// <summary>
/// Handler of <see cref="Command"/> (plan B003, "Второй проход"). The rule of the exit: however it ends, the version it was given gets an
/// outcome - <c>failed</c>, <c>deferred</c> or "forget" - and its place in the daily cap is freed or replaced by the row of the attempt.
/// The state belongs to the version: an attempt that is out of date never touches the state of a newer one.
/// </summary>
internal sealed partial class Handler(
    ICardSourceReader sources,
    IAiGateway ai,
    INameReconciler reconciler,
    INameSettling settling,
    ICardLock locks,
    IVerificationBudget budget,
    ICheckBoard board,
    ICommitOutcome outcome,
    IWriteTransactions transactions,
    IAtlasDb db,
    TimeProvider time,
    ILogger<Handler> logger) : ICommandHandler<Command, Unit>
{
    // The outcome of the version is already recorded on the board: an exception after that must not turn it into "failed".
    private bool _settled;

    /// <summary>Checks the card; the exceptions it lets out are for the log of the service, not for a client.</summary>
    /// <param name="command">Which knowledge and which version of its description.</param>
    /// <param name="ct">The token of the service stopping: a stop leaves the state as it is, the attempt row keeps the count.</param>
    public async Task<Unit> Handle(Command command, CancellationToken ct)
    {
        try
        {
            await VerifyAsync(command.KnowledgeId, command.DescriptionId, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // The service stops: the process ends, the card is picked up by the first scan of the next start.
            throw;
        }
        catch when (!_settled)
        {
            // A check that broke before its outcome was recorded is failed; one whose outcome is recorded keeps it. Either way the
            // exception goes on to the loop of the background service, the one handler of the errors of the background (standard §4).
            board.Settle(command.KnowledgeId, command.DescriptionId, CardCheck.Failed);
            throw;
        }

        return Unit.Value;
    }

    private async Task VerifyAsync(int id, int version, CancellationToken ct)
    {
        if (!await IsToCheckAsync(id, version, ct))
        {
            return;
        }

        // 3. The attempt: a row of its own, saved before the AI is asked, so that the count of the day survives a stop. 2. The cap is
        // checked again in the same step, under the gate of the budget, which also dates the row: its start and the day the cap is
        // counted for come from one reading of the clock.
        Generation attempt = NewAttempt(id);
        if (!await budget.AttemptAsync(attempt, id, version, ct))
        {
            board.Settle(id, version, CardCheck.Deferred);
            return;
        }

        Description description = await db.Descriptions.Include(d => d.Generation).SingleAsync(d => d.Id == version, ct);
        Prepared prepared = await PrepareAsync(id, description, ct);
        Reading? reading = await AskAndReadAsync(id, version, description, prepared, ct);
        if (reading is null)
        {
            return;
        }

        // 7. The write of a check waits its turn behind a card or a "more" that is being written.
        await using CardHold hold = await locks.EnterApplyingAsync(id, ct);
        if (!await IsStillCurrentAsync(id, version, ct))
        {
            return;
        }

        await WriteAsync(id, version, description, attempt, prepared, reading, ct);
    }

    // 1. The version is still the current one and is not checked: otherwise the ticket is out of date and ends by its own number.
    private async Task<bool> IsToCheckAsync(int id, int version, CancellationToken ct)
    {
        var current = await db.Descriptions
            .AsNoTracking()
            .Where(d => d.KnowledgeId == id && d.IsCurrent)
            .OrderByDescending(d => d.Id)
            .Select(d => new { d.Id, d.Verification })
            .FirstOrDefaultAsync(ct);
        if (current is not null && current.Id > version)
        {
            // A newer version is committed, perhaps not yet confirmed by its write: the place of this ticket goes to it.
            board.Superseded(id, version, current.Id);
            return false;
        }

        if (current is null || current.Id != version || current.Verification == Verification.AiVerified)
        {
            board.Settle(id, version, null);
            return false;
        }

        return true;
    }

    private static Generation NewAttempt(int id)
    {
        return new Generation
        {
            Purpose = GenerationPurpose.Verify,
            PromptVersion = VerifyPrompt.Version,
            KnowledgeId = id,
            Model = "",
        };
    }

    // 4. What the AI is asked about.
    private async Task<Prepared> PrepareAsync(int id, Description description, CancellationToken ct)
    {
        List<Link> links = await LiveLinksAsync(id, ct);
        List<Claim> claims = await ClaimsOfAsync(links, ct);
        VerifyScope scope = await ScopeOfAsync(id, description, ct);
        CardSource source = await sources.ReadAsync(id, ct) ?? throw new InvalidOperationException($"The knowledge {id} is not there.");
        VerifyLink[] asked = [.. links.Select(l => AskedLink(l, NewestClaim(claims, l.Id)))];
        var input = new VerifyInput(source.Title, source.ArticleStart, description.Body, scope, asked);
        return new Prepared(links, claims, scope, asked, input);
    }

    // 5 and 6. Asks the AI and reads the answer; null when the check ended here (its outcome is on the board).
    private async Task<Reading?> AskAndReadAsync(int id, int version, Description description, Prepared prepared, CancellationToken ct)
    {
        AiReply? reply = await AskAsync(id, version, prepared.Input, ct);
        return reply is null ? null : ReadAnswer(id, version, description, prepared, reply);
    }

    // 5. The AI answers outside any transaction; a limit or a missing AI is a failed check, the attempt stays without an answer.
    private async Task<AiReply?> AskAsync(int id, int version, VerifyInput input, CancellationToken ct)
    {
        try
        {
            return await ai.AskAsync(VerifyPrompt.For(input), ct);
        }
        catch (Exception exception) when (exception is AiTimeoutException or AiUnavailableException)
        {
            LogNotAnswered(logger, id, version, exception.GetType().Name);
            board.Settle(id, version, CardCheck.Failed);
            return null;
        }
    }

    // 6. The answer is read and its edits are made on the text that was checked.
    private Reading? ReadAnswer(int id, int version, Description description, Prepared prepared, AiReply reply)
    {
        try
        {
            // After "more" only the links under CHECK THIS may be changed: naming one that was checked before is a bad answer.
            int[] named =
                [.. prepared.Asked.Where(a => !prepared.Scope.OnlyAdded || a.Step != Verification.AiVerified).Select(a => a.Id)];
            VerifyAnswer answer = VerifyAnswerParser.Parse(reply.Text, named);
            string body = VerifyFixes.Apply(description.Body, answer.Fixes, prepared.Scope.Start);
            return new Reading(reply, answer, body);
        }
        catch (BadVerifyAnswerException exception)
        {
            LogBadAnswer(logger, id, version, exception.Message);
            board.Settle(id, version, CardCheck.Failed);
            return null;
        }
    }

    // 8. Fresh read under the lock: "more" may have been written meanwhile, then this result is for a text that is gone.
    private async Task<bool> IsStillCurrentAsync(int id, int version, CancellationToken ct)
    {
        int? now = await db.Descriptions
            .AsNoTracking()
            .Where(d => d.KnowledgeId == id && d.IsCurrent)
            .OrderByDescending(d => d.Id)
            .Select(d => (int?)d.Id)
            .FirstOrDefaultAsync(ct);
        if (now == version)
        {
            return true;
        }

        LogDiscarded(logger, id, version);
        if (now > version)
        {
            board.Superseded(id, version, now.Value);
        }
        else
        {
            board.Settle(id, version, null);
        }

        return false;
    }

    // 9. The names of the new text: those that were marked before keep their rows, the others are reconciled.
    private async Task<(IReadOnlyList<Reconciliation> Carried, IReadOnlyList<Resolution> Resolved)> ResolveNamesAsync(
        int id, Description description, string body, List<Link> links, CancellationToken ct)
    {
        IReadOnlyList<Reconciliation> carried = await PriorMentionsAsync(description, body, ct);
        string[] fresh = [.. CardText.Read(body).Mentions
            .Select(m => m.Target)
            .Distinct(StringComparer.Ordinal)
            .Where(n => carried.All(r => r.Said.Trim() != n))];
        int[] neighbours = [id, .. links.Select(l => l.ToId).Distinct()];
        IReadOnlyList<Resolution> resolved = fresh.Length == 0 ? [] : await reconciler.ResolveAsync(fresh, neighbours, ct);
        return (carried, resolved);
    }

    // 9-11. The names, then one short transaction writes the result; the commit makes it true.
    private async Task WriteAsync(
        int id, int version, Description description, Generation attempt, Prepared prepared, Reading reading, CancellationToken ct)
    {
        (IReadOnlyList<Reconciliation> carried, IReadOnlyList<Resolution> resolved) =
            await ResolveNamesAsync(id, description, reading.Body, prepared.Links, ct);
        await using IWriteTransaction transaction = await transactions.BeginAsync(ct);
        NamesSettled settled = await settling.LockNewAsync(transaction, resolved, ct);
        IReadOnlyList<Knowledge?> made = settling.Materialize(settled.Resolutions);

        description.IsCurrent = false;
        await db.SaveChangesAsync(ct);
        attempt.Model = reading.Reply.Model;
        attempt.DurationMs = reading.Reply.DurationMs;
        attempt.RawOutput = reading.Answer.Json;
        var verified = new Description
        {
            KnowledgeId = id,
            Generation = attempt,
            Body = reading.Body,
            Verification = Verification.AiVerified,
            IsCurrent = true,
        };
        db.Descriptions.Add(verified);
        ApplyToLinks(prepared.Links, prepared.Claims, reading.Answer, attempt);
        AddMentionRows(attempt, carried, settled.Resolutions, made);
        await db.SaveChangesAsync(ct);

        await CommitAsync(transaction, new VerifiedVersion(id, version, verified.Id), attempt.Id, ct);
    }

    // The commit is never cancelled once begun. A lost confirmation is asked about in the primary database, under the same lock: a new
    // version of the description made by this attempt means the check took place. An error before the commit is a rollback that is
    // known: the caller's catch makes the check failed. A check that took place tells the board the version it wrote, so that a
    // request that read the checked version is stale.
    private async Task CommitAsync(IWriteTransaction transaction, VerifiedVersion written, int attemptId, CancellationToken ct)
    {
        int id = written.KnowledgeId;
        int version = written.Checked;
        try
        {
            await transaction.CommitAsync(CancellationToken.None);
        }
        catch (CommitOutcomeUnknownException)
        {
            if (await WasStoredAsync(id, version, attemptId, ct))
            {
                board.Verified(id, version, written.Written);
                return;
            }

            board.Settle(id, version, CardCheck.Failed);
            return;
        }

        board.Verified(id, version, written.Written);
    }

    private async Task<bool> WasStoredAsync(int id, int version, int attemptId, CancellationToken ct)
    {
        bool? stored = null;
        try
        {
            stored = await outcome.DescriptionOfGenerationExistsAsync(attemptId, ct);
        }
        finally
        {
            // Not told by the database: if the version is not written the next scan picks the card up, if it is, "done" is read.
            // The transition is "forget", not "failed"; it is recorded here, and the exception goes on, unchanged, to the loop of
            // the background service, which writes it to the log whole.
            if (stored is null)
            {
                LogOutcomeUnknown(logger, version);
                board.Settle(id, version, null);
                _settled = true;
            }
        }

        return stored.Value;
    }

    // The links of the card in the order of the compass: family, then number. The recorded answers count by this order.
    private Task<List<Link>> LiveLinksAsync(int id, CancellationToken ct)
    {
        return db.Links
            .Include(l => l.To)
            .Include(l => l.Kind!)
            .ThenInclude(k => k.Family)
            .Where(l => l.FromId == id && l.RetiredAt == null)
            .OrderBy(l => l.Kind!.Family!.Position)
            .ThenBy(l => l.Id)
            .ToListAsync(ct);
    }

    private async Task<List<Claim>> ClaimsOfAsync(List<Link> links, CancellationToken ct)
    {
        int[] ids = [.. links.Select(l => l.Id)];
        return await db.Claims.Where(c => c.LinkId != null && ids.Contains(c.LinkId.Value)).ToListAsync(ct);
    }

    // The newest claim of a link is the one with the greatest number.
    private static Claim? NewestClaim(List<Claim> claims, int linkId) => claims.Where(c => c.LinkId == linkId).MaxBy(c => c.Id);

    private static VerifyLink AskedLink(Link link, Claim? claim)
    {
        return new VerifyLink(
            link.Id,
            link.To!.Title,
            link.Kind!.Family!.Code,
            link.Kind.Label,
            claim?.Body ?? "",
            claim?.EpistemicStatus,
            claim?.Verification ?? Verification.AiCreated);
    }

    private async Task<VerifyScope> ScopeOfAsync(int id, Description description, CancellationToken ct)
    {
        var before = await db.Descriptions
            .AsNoTracking()
            .Where(d => d.KnowledgeId == id && d.Id < description.Id)
            .OrderByDescending(d => d.Id)
            .Select(d => new { d.Verification, d.Body })
            .FirstOrDefaultAsync(ct);
        return VerifyScope.Of(description.Generation!.PromptVersion, description.Body, before?.Verification, before?.Body);
    }

    // The rows of the names the earlier text marked, for the names the new text still marks.
    private async Task<IReadOnlyList<Reconciliation>> PriorMentionsAsync(Description description, string body, CancellationToken ct)
    {
        string[] named = [.. CardText.Read(body).Mentions.Select(m => m.Target).Distinct(StringComparer.Ordinal)];
        if (named.Length == 0)
        {
            return [];
        }

        List<Reconciliation> rows = await db.Reconciliations
            .AsNoTracking()
            .Where(r => r.GenerationId == description.GenerationId && r.Context == ReconciliationContext.Description)
            .OrderBy(r => r.Id)
            .ToListAsync(ct);
        return [.. rows.GroupBy(r => r.Said.Trim()).Where(g => named.Contains(g.Key)).Select(g => g.First())];
    }

    // A link that the answer does not list is confirmed; a fix is a new claim; a drop withdraws the link.
    private void ApplyToLinks(List<Link> links, List<Claim> claims, VerifyAnswer answer, Generation attempt)
    {
        var changes = answer.Links.ToDictionary(c => c.Id);
        DateTimeOffset moment = time.GetUtcNow();
        foreach (Link link in links)
        {
            Claim? newest = NewestClaim(claims, link.Id);
            if (!changes.TryGetValue(link.Id, out VerifyLinkChange? change))
            {
                newest?.Verification = Verification.AiVerified;
                continue;
            }

            if (change.Action == VerifyAction.Drop)
            {
                link.RetiredAt = moment;
                continue;
            }

            db.Claims.Add(new Claim
            {
                Link = link,
                Body = change.Claim!,
                EpistemicStatus = change.Status ?? newest?.EpistemicStatus,
                Verification = Verification.AiVerified,
                Generation = attempt,
            });
        }
    }

    private void AddMentionRows(
        Generation attempt, IReadOnlyList<Reconciliation> carried, IReadOnlyList<Resolution> resolved, IReadOnlyList<Knowledge?> made)
    {
        foreach (Reconciliation row in carried)
        {
            db.Reconciliations.Add(new Reconciliation
            {
                Generation = attempt,
                Context = ReconciliationContext.Description,
                Said = row.Said,
                Outcome = row.Outcome,
                KnowledgeId = row.KnowledgeId,
            });
        }

        for (int i = 0; i < resolved.Count; i++)
        {
            db.Reconciliations.Add(new Reconciliation
            {
                Generation = attempt,
                Context = ReconciliationContext.Description,
                Said = resolved[i].Said,
                Outcome = resolved[i].Outcome,
                KnowledgeId = resolved[i].KnowledgeId,
                Knowledge = made[i],
            });
        }
    }

    [LoggerMessage(
        Level = LogLevel.Warning,
        Message = "Check of the version {DescriptionId}: the commit was not confirmed and the database could not tell if it was made; " +
            "the state is forgotten")]
    private static partial void LogOutcomeUnknown(ILogger logger, int descriptionId);

    [LoggerMessage(
        Level = LogLevel.Warning, Message = "Check of knowledge {KnowledgeId}, version {DescriptionId}: the AI gave no answer ({Reason})")]
    private static partial void LogNotAnswered(ILogger logger, int knowledgeId, int descriptionId, string reason);

    [LoggerMessage(
        Level = LogLevel.Warning, Message = "Check of knowledge {KnowledgeId}, version {DescriptionId}: the answer is unusable: {Reason}")]
    private static partial void LogBadAnswer(ILogger logger, int knowledgeId, int descriptionId, string reason);

    [LoggerMessage(
        Level = LogLevel.Information,
        Message = "Check of knowledge {KnowledgeId}, version {DescriptionId}: a newer version is written, the result is dropped")]
    private static partial void LogDiscarded(ILogger logger, int knowledgeId, int descriptionId);

    // The version that was checked and the version the check wrote.
    private readonly record struct VerifiedVersion(int KnowledgeId, int Checked, int Written);

    // What the AI is asked about: the live links with their claims, the part of the text to check, and the input built from them.
    private sealed record Prepared(List<Link> Links, List<Claim> Claims, VerifyScope Scope, VerifyLink[] Asked, VerifyInput Input);

    // The answer of the AI and what was read from it: the edits and the new text.
    private sealed record Reading(AiReply Reply, VerifyAnswer Answer, string Body);
}
