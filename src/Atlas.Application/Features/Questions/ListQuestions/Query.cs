using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.ListQuestions;

/// <summary>Asked questions, newest first, by pages. Suggested but not asked ones are not in it.</summary>
internal sealed record Query(int Page, int Size) : IQuery<IReadOnlyList<QuestionSummary>>;
