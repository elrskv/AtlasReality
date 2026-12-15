using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Domain;
using FluentValidation;
using Microsoft.Extensions.Options;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>Scenarios 1 and 2: the author asks; the answer, the route and three next questions come back and are written.</summary>
/// <param name="Question">The question as typed; the validator checks its length against the setting, the handler makes it
/// canonical.</param>
/// <param name="SubmissionId">The number of the submission from <c>Idempotency-Key</c>; null when the request had none.</param>
public sealed record Command(string Question, Guid? SubmissionId = null) : ISubmittedCommand
{
    /// <inheritdoc />
    public SubmissionForm Form => SubmissionForm.Own(Question);
}

/// <summary>
/// The question must not be longer than the setting allows, and must not be empty in its canonical form (control and format characters
/// and spaces gone).
/// </summary>
internal sealed class Validator : AbstractValidator<Command>
{
    /// <summary>Declares the rules for the question text.</summary>
    /// <param name="options">The settings of questions; the limit is read once, at the creation of the validator.</param>
    public Validator(IOptions<QuestionOptions> options)
    {
        int max = options.Value.MaxLength;
        // The length is checked on the text as it came, before the canonical form: 2000 spaces are "too long", not "empty" (spec B001, 9a).
        // A length from a setting is checked here and not by an attribute: attributes cannot read settings (backend standard, section 6).
        // The canonical form can empty a text that only looks full (control, zero-width characters, spaces); the attributes of Request
        // cannot see that (TD-09).
        RuleFor(c => c.Question)
            .Cascade(CascadeMode.Stop)
            .NotNull().WithMessageKey(MessageKey.QuestionEmpty.With())
            .Must(text => text.Length <= max).WithMessageKey(MessageKey.QuestionTooLong.With(max))
            .Must(text => SubmissionText.Canonical(text).Length > 0).WithMessageKey(MessageKey.QuestionEmpty.With());
    }
}

/// <summary>
/// Handler of <see cref="Command"/>: one AI call, reconciliation of the route names, then one short transaction that writes everything
/// (spec B001, scenarios 1 and 2; backend standard, section 7).
/// </summary>
internal sealed class Handler(IQuestionAnswering answering, IAtlasDb db, IWriteTransactions transactions, TimeProvider time)
    : ICommandHandler<Command, QuestionView>
{
    /// <summary>Asks the AI, reconciles the names it gave and writes the question with its answer, route and next questions.</summary>
    /// <param name="command">The question.</param>
    /// <param name="ct">Cancels the work; the endpoint passes the application-stopping token (section 60).</param>
    public async Task<QuestionView> Handle(Command command, CancellationToken ct)
    {
        // The validator has already refused a question that is too long or empty in its canonical form; the AI and the table get that
        // form, the same one the fingerprint is made of, and nothing is cut (spec B001 1.4, scope item 21).
        string text = SubmissionText.Canonical(command.Question);

        // No transaction yet: the AI takes seconds and nothing may be held open meanwhile (backend standard, section 7).
        Answered answered = await answering.AnswerAsync(text, ct);

        // Disposing without Commit rolls back, so any failure below leaves nothing; in a dry run Commit does nothing and the dry run rolls
        // back.
        await using IWriteTransaction transaction = await transactions.BeginAsync(ct);
        // First thing in the transaction: the names that are new are looked for again under their locks (clarification 24).
        answered = await answering.LockNewNamesAsync(transaction, answered, ct);

        var question = new Question { Body = text };
        // The number and the fingerprint of the submission go into the same row, in the same transaction (clarification 17).
        SubmissionFingerprint.Stamp(command, question);
        db.Questions.Add(question);
        // Everything is added to the context and written by one SaveChanges: the question, the generation, the route and the new
        // knowledge are all or nothing.
        IReadOnlyList<(RouteStep Step, Reconciliation Reconciliation)> steps = answering.Attach(question, answered, time.GetUtcNow());
        await db.SaveChangesAsync(ct);
        // The deadline may run out up to COMMIT; the transaction does not pass the token to COMMIT itself - an abandoned commit leaves a
        // number whose outcome nobody knows.
        await transaction.CommitAsync(ct);
        return answering.View(question, answered, steps);
    }
}
