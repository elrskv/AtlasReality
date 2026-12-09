namespace Atlas.Service.Features.Questions;

/// <summary>An asked question: the answer, the route and the next questions. The same form for asking and for reading it back.</summary>
/// <param name="Next">Three questions suggested after the answer. Questions asked by the probe before the product may have none.</param>
public sealed record QuestionView(
    int Id, string Question, string Answer, IReadOnlyList<RouteStepView> Route, IReadOnlyList<string> Next, DateTimeOffset AskedAt);
