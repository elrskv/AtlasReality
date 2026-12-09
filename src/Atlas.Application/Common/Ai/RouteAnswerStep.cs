namespace Atlas.Application.Common.Ai;

/// <summary>A step of the route as the AI named it, before reconciliation.</summary>
public sealed record RouteAnswerStep(string Name, string Why);
