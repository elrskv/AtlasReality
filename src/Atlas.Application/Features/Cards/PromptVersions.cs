namespace Atlas.Application.Features.Cards;

/// <summary>
/// The starts of the prompt versions the service writes into <c>atlas.generation</c>. The reader and the rescan tell a card written by
/// the service from one of the probe by the first of them (spec B003, decision 150; T02: the probe's versions never start so).
/// </summary>
public static class PromptVersions
{
    /// <summary>Every call the service makes starts so; the probe's calls do not.</summary>
    public const string Service = "product-";

    /// <summary>The call that extends a card ("more").</summary>
    public const string More = "product-card-more-";

    /// <summary>The attempts of the second pass; they are what the daily cap counts.</summary>
    public const string Verify = "product-verify-";
}
