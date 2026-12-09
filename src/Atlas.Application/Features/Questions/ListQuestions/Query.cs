using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.ListQuestions;

/// <summary>Asked questions, newest first, by pages. Suggested but not asked ones are not in it.</summary>
/// <param name="Page">Page number from 1.</param>
/// <param name="Size">Page size from 1 to 200.</param>
internal sealed record Query(int Page, int Size) : IQuery<IReadOnlyList<QuestionSummary>>;
