using Atlas.Domain.Codes;

namespace Atlas.Domain.Reconciling;

/// <summary>What a name written by the AI resolved to.</summary>
/// <param name="Said">The name exactly as the AI wrote it.</param>
/// <param name="Name">The cleaned name: the title of a knowledge that is created.</param>
/// <param name="Outcome">What the name resolved to.</param>
/// <param name="KnowledgeId">Null when the outcome is <c>created</c>: the knowledge is made by the command that writes.</param>
/// <param name="Norm"><c>atlas.norm(Name)</c> for a knowledge to create: its name goes to <c>atlas.name</c>.</param>
public sealed record Resolution(string Said, string Name, ReconciliationOutcome Outcome, int? KnowledgeId, string? Norm = null);
