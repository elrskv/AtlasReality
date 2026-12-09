namespace Atlas.Application.Features.Questions;

/// <summary>A line of the list of asked questions.</summary>
public sealed record QuestionSummary(int Id, string Question, DateTimeOffset AskedAt);
