using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Stars;

/// <summary>Turns the stored card and the marks of the service into <see cref="CardCheck"/> (plan B003, "Сборка check").</summary>
public static class CardCheckRule
{
    /// <summary>The check of the current description; the first row of the table that fits wins.</summary>
    /// <param name="verification">The verification step of the current description.</param>
    /// <param name="descriptionId">The number of the current description.</param>
    /// <param name="writtenByService">The description was written by the service, not by the probe.</param>
    /// <param name="marks">The marks of the service for the knowledge.</param>
    /// <param name="instanceWrites">False on an instance that must not write (<c>Atlas:ForceDry</c>).</param>
    public static CardCheck Of(
        Verification verification,
        int descriptionId,
        bool writtenByService,
        CardMarksSnapshot marks,
        bool instanceWrites)
    {
        if (verification == Verification.AiVerified)
        {
            return CardCheck.Done;
        }

        if (marks.Checks.TryGetValue(descriptionId, out CardCheck state))
        {
            return state;
        }

        if (!instanceWrites || !writtenByService)
        {
            return CardCheck.None;
        }

        // Between the start and the end of the first rescan the card may be queued any moment: "deferred" would stop the sky asking
        return marks.Scanned ? CardCheck.Deferred : CardCheck.Pending;
    }
}
