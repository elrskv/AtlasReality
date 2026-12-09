namespace Atlas.Application.Features.Sky;

/// <summary>The route of an asked question as a constellation: its knowledge in route order.</summary>
public sealed record ConstellationInfo(int QuestionId, string Question, IReadOnlyList<int> Steps);
