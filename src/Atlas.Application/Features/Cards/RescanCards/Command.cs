using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards.Board;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Cards.RescanCards;

/// <summary>
/// The scan of the cards the service wrote (spec B003, "Асинхронно", point 1): at the start of the service and at the change of the day
/// the background service sends it. The answer is how many cards were put in the queue.
/// </summary>
/// <param name="At">
/// The moment of the scan by the clock of the sender: the attempts are counted for its local day, and the board takes that day as
/// scanned - one reading of the clock for the sender, the count and the board. Null: the moment the attempts are counted.
/// </param>
public sealed record Command(DateTimeOffset? At = null) : ICommand<int>;

/// <summary>
/// Handler of <see cref="Command"/>: one step, not "clear and build again" (plan B003, "Второй проход"). It reads the current
/// descriptions that the service wrote and nobody has checked; the board lets the newest ones take the room of the day left.
/// Cards of the probe, knowledge without a card and cards already checked are not read.
/// </summary>
internal sealed class Handler(IAtlasDb db, IVerificationBudget budget, WriteMode mode) : ICommandHandler<Command, int>
{
    /// <summary>Puts the cards of the service in the queue, as many as the cap of the day has room for.</summary>
    /// <param name="command">The moment of the scan; the scan looks at the whole database.</param>
    /// <param name="ct">Cancels the reads (the service stops).</param>
    /// <returns>How many cards were put in the queue.</returns>
    public async Task<int> Handle(Command command, CancellationToken ct)
    {
        // An instance that cannot write has no queue: no check would ever run, and "pending" would never end for the sky.
        if (mode.IsDry)
        {
            return 0;
        }

        var rows = await db.Descriptions
            .AsNoTracking()
            .Where(d => d.IsCurrent
                && d.Verification == Verification.AiCreated
                && d.Generation!.PromptVersion!.StartsWith(PromptVersions.Service))
            .OrderByDescending(d => d.Id)
            .Select(d => new { d.KnowledgeId, DescriptionId = d.Id })
            .ToListAsync(ct);
        return await budget.RefillAsync([.. rows.Select(r => new QueuedCard(r.KnowledgeId, r.DescriptionId))], command.At, ct);
    }
}
