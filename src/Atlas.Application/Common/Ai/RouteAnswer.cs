namespace Atlas.Application.Common.Ai;

/// <summary>The AI's answer to a question: the answer, the route, three next questions.</summary>
internal sealed record RouteAnswer(string Answer, IReadOnlyList<RouteAnswerStep> Route, IReadOnlyList<string> Next);
