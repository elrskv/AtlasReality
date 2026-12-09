using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.GetQuestion;

/// <summary>An asked question with its answer, route and next questions.</summary>
internal sealed record Query(int Id) : IQuery<QuestionView>;
