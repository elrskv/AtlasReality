namespace Atlas.Application.Common;

/// <summary>Names the scenario a type belongs to: the folder <c>Features.&lt;Feature&gt;.&lt;Scenario&gt;</c> (ADR 0008).</summary>
public static class ScenarioName
{
    // The type has a namespace; the fallback only keeps the compiler quiet without a null-forgiving operator.
    // "Atlas.Application.Common" minus "Common" plus "Features.": built from the type itself, so renaming the root namespace keeps it
    // right.
    private static readonly string FeaturesNamespace =
        (typeof(ScenarioName).Namespace ?? "Atlas.Application.Common")[..^"Common".Length] + "Features.";

    /// <summary>
    /// For a type in <c>Atlas.Application.Features.&lt;Feature&gt;.&lt;Scenario&gt;</c> (or deeper) returns <c>&lt;Scenario&gt;</c>;
    /// for any other type, including one shared by a feature (<c>Features.&lt;Feature&gt;</c>), returns null.
    /// </summary>
    /// <param name="type">Any type, usually a request.</param>
    public static string? Of(Type type)
    {
        if (type.Namespace is not { } ns || !ns.StartsWith(FeaturesNamespace, StringComparison.Ordinal))
        {
            return null;
        }

        string[] path = ns[FeaturesNamespace.Length..].Split('.');
        return path.Length >= 2 ? path[1] : null;
    }
}
