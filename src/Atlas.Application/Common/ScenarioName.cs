namespace Atlas.Application.Common;

/// <summary>Names the scenario a type belongs to: the folder <c>Features.&lt;Feature&gt;.&lt;Scenario&gt;</c> (ADR 0008).</summary>
public static class ScenarioName
{
    private static readonly string FeaturesNamespace = typeof(ScenarioName).Namespace![..^"Common".Length] + "Features.";

    /// <summary>
    /// For a type in <c>Atlas.Application.Features.&lt;Feature&gt;.&lt;Scenario&gt;</c> (or deeper) returns <c>&lt;Scenario&gt;</c>;
    /// for any other type, including one shared by a feature (<c>Features.&lt;Feature&gt;</c>), returns null.
    /// </summary>
    public static string? Of(Type type)
    {
        if (type.Namespace is not { } ns || !ns.StartsWith(FeaturesNamespace, StringComparison.Ordinal))
        {
            return null;
        }

        var path = ns[FeaturesNamespace.Length..].Split('.');
        return path.Length >= 2 ? path[1] : null;
    }
}
