namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// An instance that cannot write (<c>Atlas:ForceDry</c>) with the AI of a test and its counters: what a tester's instance does about
/// the checks can be counted. The checks have room (the cap is 20), so only the instance itself keeps them from running.
/// </summary>
public sealed class CardForceDryFactory() : CardFactory(20)
{
    /// <inheritdoc />
    protected override IReadOnlyDictionary<string, string?> Extra =>
        new Dictionary<string, string?>(base.Extra) { ["Atlas:ForceDry"] = "true" };
}
