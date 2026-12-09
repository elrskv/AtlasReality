namespace Atlas.Application.Features.Questions;

/// <summary>A line of the list of asked questions.</summary>
/// <param name="Id">The question id.</param>
/// <param name="Question">The question text.</param>
/// <param name="AskedAt">When it was asked.</param>
/// <example>
/// { "id": 7, "question": "Почему небо голубое?", "askedAt": "2026-12-09T10:15:30.123456+00:00" }
/// </example>
public sealed record QuestionSummary(int Id, string Question, DateTimeOffset AskedAt);
