using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Questions;

/// <summary>A step of the route: the knowledge, how the AI named it and how the name was reconciled.</summary>
/// <param name="KnowledgeId">The knowledge number; the star to fly to.</param>
/// <param name="Name">Title of the knowledge.</param>
/// <param name="Said">The name as the AI wrote it.</param>
/// <param name="Why">One sentence from the AI on why this step is in the route.</param>
/// <param name="Outcome">How the name was reconciled: found, synonym, ambiguous or created.</param>
public sealed record RouteStepView(int KnowledgeId, string Name, string Said, string Why, ReconciliationOutcome Outcome);
