namespace Atlas.Application.Common;

/// <summary>
/// Names the scenario a type belongs to: the folder <c>Features.&lt;Feature&gt;.&lt;Scenario&gt;</c> of any assembly of the service
/// (ADR 0008, addendum 2): the scenario lives in Application and its address in Api, in a folder with the same path.
/// </summary>
public static class ScenarioName
{
    // Atlas.<Assembly>.Features.<Feature>.<Scenario>: the scenario is the fifth segment.
    private const int ScenarioSegment = 4;

    /// <summary>
    /// For a type in <c>Atlas.&lt;Assembly&gt;.Features.&lt;Feature&gt;.&lt;Scenario&gt;</c> (or deeper) returns <c>&lt;Scenario&gt;</c>;
    /// for any other type, including one shared by a feature (<c>Features.&lt;Feature&gt;</c>), returns null.
    /// </summary>
    /// <param name="type">Any type, usually a request.</param>
    public static string? Of(Type type)
    {
        string[] path = (type.Namespace ?? "").Split('.');
        bool inFeatures = path.Length > ScenarioSegment && path[0] == "Atlas" && path[2] == "Features";
        return inFeatures ? path[ScenarioSegment] : null;
    }
}
