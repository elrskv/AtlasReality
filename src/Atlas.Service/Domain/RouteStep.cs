namespace Atlas.Service.Domain;

/// <summary>A step of the route that answers a question. No knowledge until an ambiguous name is resolved. Table <c>atlas.route_step</c>.</summary>
public sealed class RouteStep
{
    public int QuestionId { get; set; }

    public Question? Question { get; set; }

    public short Position { get; set; }

    public int? KnowledgeId { get; set; }

    public Knowledge? Knowledge { get; set; }

    public int ReconciliationId { get; set; }

    public Reconciliation? Reconciliation { get; set; }

    public string? Why { get; set; }
}
