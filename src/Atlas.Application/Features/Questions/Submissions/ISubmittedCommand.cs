using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>
/// A command that asks a question and may carry the number of the submission (<c>Idempotency-Key</c>). <c>SubmissionBehavior</c> gives
/// such a command the deadline of a question and, with a number, the recognition of a retry (spec B001, clarification 17).
/// </summary>
public interface ISubmittedCommand : ICommand<QuestionView>
{
    /// <summary>The number the sky gave this submission; null when the request had none.</summary>
    Guid? SubmissionId { get; }

    /// <summary>What the submission asks: two submissions with the same form are the same question.</summary>
    SubmissionForm Form { get; }
}
