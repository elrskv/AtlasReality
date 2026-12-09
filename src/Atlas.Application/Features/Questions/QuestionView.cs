using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Features.Questions;

/// <summary>An asked question: the answer, the route and the next questions. The same form for asking and for reading it back.</summary>
/// <param name="Verification">
/// Verification step of the answer and the route (constitution, article 10: AI content is marked as such). The AI writes
/// them in one pass without a second check, so it is always <c>ai_created</c> for now.
/// </param>
/// <param name="Next">Three questions suggested after the answer. Questions asked by the probe before the product may have none.</param>
public sealed record QuestionView(
    int Id,
    string Question,
    string Answer,
    Verification Verification,
    IReadOnlyList<RouteStepView> Route,
    IReadOnlyList<string> Next,
    DateTimeOffset AskedAt);
