using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.GetQuestionBySubmission;

/// <summary>The question that was asked with this number of submission: how the sky finds its answer after a dropped connection.</summary>
/// <param name="SubmissionId">The number the sky sent as <c>Idempotency-Key</c>.</param>
public sealed record Query(Guid SubmissionId) : IQuery<QuestionView>;
