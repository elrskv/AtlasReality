namespace Atlas.Application.Common.Ai;

/// <summary>A step of the route as the AI named it, before reconciliation.</summary>
/// <param name="Name">Title of the Russian Wikipedia article as the AI remembers it.</param>
/// <param name="Why">One sentence on why the step is in the route.</param>
internal sealed record RouteAnswerStep(string Name, string Why);
