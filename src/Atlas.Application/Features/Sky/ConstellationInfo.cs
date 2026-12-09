namespace Atlas.Application.Features.Sky;

/// <summary>The route of an asked question as a constellation: its knowledge in route order.</summary>
/// <param name="QuestionId">The asked question the route answers.</param>
/// <param name="Question">The question text.</param>
/// <param name="Steps">Knowledge numbers in route order.</param>
public sealed record ConstellationInfo(int QuestionId, string Question, IReadOnlyList<int> Steps);
