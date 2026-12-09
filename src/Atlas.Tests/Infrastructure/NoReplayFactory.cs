namespace Atlas.Tests.Infrastructure;

/// <summary>The service whose AI has nothing recorded: every AI call fails with ai-unavailable, never a real call.</summary>
public sealed class NoReplayFactory : AtlasFactory
{
    protected override IReadOnlyDictionary<string, string?> Extra
    {
        get
        {
            return new Dictionary<string, string?>
            {
                ["Atlas:Ai:ReplayDir"] = Path.Combine(Path.GetTempPath(), "atlas-no-replay-" + Guid.NewGuid().ToString("N")),
            };
        }
    }
}
