using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Features.Questions;

/// <summary>A step of the route: the knowledge, how the AI named it and how the name was reconciled.</summary>
/// <param name="Name">Title of the knowledge.</param>
/// <param name="Said">The name as the AI wrote it.</param>
public sealed record RouteStepView(int KnowledgeId, string Name, string Said, string Why, ReconciliationOutcome Outcome);
