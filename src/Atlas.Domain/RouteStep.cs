namespace Atlas.Domain;

/// <summary>
/// A step of the route that answers a question. No knowledge until an ambiguous name is resolved. Table <c>atlas.route_step</c>.
/// </summary>
public sealed class RouteStep
{
    /// <summary>The question whose answer the step belongs to (first part of the key).</summary>
    public int QuestionId { get; set; }

    /// <summary>Navigation to <see cref="QuestionId"/>.</summary>
    public Question? Question { get; set; }

    /// <summary>Place of the step in the route (second part of the key).</summary>
    public short Position { get; set; }

    /// <summary>The knowledge of the step; null until an ambiguous name is resolved.</summary>
    public int? KnowledgeId { get; set; }

    /// <summary>Navigation to <see cref="KnowledgeId"/>.</summary>
    public Knowledge? Knowledge { get; set; }

    /// <summary>How the name of the step was reconciled.</summary>
    public int ReconciliationId { get; set; }

    /// <summary>Navigation to <see cref="ReconciliationId"/>.</summary>
    public Reconciliation? Reconciliation { get; set; }

    /// <summary>One-line reason the AI gave for the step.</summary>
    public string? Why { get; set; }
}
