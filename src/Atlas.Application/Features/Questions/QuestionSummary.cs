namespace Atlas.Application.Features.Questions;

/// <summary>A line of the list of asked questions.</summary>
/// <param name="Id">The question id.</param>
/// <param name="Question">The question text.</param>
/// <param name="AskedAt">When it was asked.</param>
public sealed record QuestionSummary(int Id, string Question, DateTimeOffset AskedAt);
