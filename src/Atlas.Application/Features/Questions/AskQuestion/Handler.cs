using Atlas.Application.Common.Input;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Domain;
using Microsoft.Extensions.Options;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>
/// Handler of <see cref="Command"/>: one AI call, reconciliation of the route names, then one short transaction that writes everything
/// (spec B001, scenarios 1 and 2; backend standard, section 7).
/// </summary>
internal sealed class Handler(
    IQuestionAnswering answering, IAtlasDb db, IWriteTransactions transactions, TimeProvider time, IOptions<QuestionOptions> options)
    : ICommandHandler<Command, QuestionView>
{
    /// <summary>Asks the AI, reconciles the names it gave and writes the question with its answer, route and next questions.</summary>
    /// <param name="command">The question.</param>
    /// <param name="ct">Cancels the work; the endpoint passes the application-stopping token (section 60).</param>
    public async Task<QuestionView> Handle(Command command, CancellationToken ct)
    {
        // The validator has already refused a question that is too long or empty after cleaning, so the cleaning cuts nothing.
        string text = HumanText.Clean(command.Question, options.Value.MaxLength);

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
        // The deadline may run out up to here; once the commit begins nothing may cancel it - an abandoned commit leaves a number whose
        // outcome nobody knows - so it gets no token.
        ct.ThrowIfCancellationRequested();
        await transaction.CommitAsync(CancellationToken.None);
        return answering.View(question, answered, steps);
    }
}
