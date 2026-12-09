namespace Atlas.Service.Tests.Infrastructure;

/// <summary>An instance that cannot write: <c>Atlas:ForceDry=true</c>, as the configurations for testers (section 55).</summary>
public sealed class ForceDryFactory : AtlasFactory
{
    protected override IReadOnlyDictionary<string, string?> Extra => new Dictionary<string, string?> { ["Atlas:ForceDry"] = "true" };
}
