namespace Atlas.Application.Common.Ai;

/// <summary>The AI's answer to a question: the answer, the route, three next questions.</summary>
/// <param name="Answer">Direct answer, 2-4 Russian sentences.</param>
/// <param name="Route">Steps from what the question is about to what explains it.</param>
/// <param name="Next">Exactly three follow-up questions.</param>
internal sealed record RouteAnswer(string Answer, IReadOnlyList<RouteAnswerStep> Route, IReadOnlyList<string> Next);
