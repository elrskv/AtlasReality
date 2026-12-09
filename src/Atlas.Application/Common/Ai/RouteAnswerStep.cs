namespace Atlas.Application.Common.Ai;

/// <summary>A step of the route as the AI named it, before reconciliation.</summary>
internal sealed record RouteAnswerStep(string Name, string Why);
