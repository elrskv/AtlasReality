namespace Atlas.Application.Features.Cards;

/// <summary>What a request to check a card came to (spec B003, UC-4).</summary>
public enum VerificationRequested
{
    /// <summary>The card waits for its check or is being checked now; the address answers 202.</summary>
    Queued,

    /// <summary>The card is already checked by the AI: nothing is done; the address answers 200 without a body.</summary>
    AlreadyVerified,
}
