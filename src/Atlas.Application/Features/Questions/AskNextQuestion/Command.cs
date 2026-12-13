using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Domain;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions.AskNextQuestion;

/// <summary>
/// Asking one of the three questions suggested after an answer. Not asked yet - the answer and the route go into the same
/// row; asked already - a new question with the same text (clarification 6).
/// </summary>
/// <param name="QuestionId">The question whose answer suggested the next ones.</param>
/// <param name="N">Which of the three suggestions, from 1 (the order of their ids).</param>
/// <param name="SubmissionId">The number of the submission from <c>Idempotency-Key</c>; null when the request had none.</param>
public sealed record Command(int QuestionId, int N, Guid? SubmissionId = null) : ISubmittedCommand
{
    /// <inheritdoc />
    public SubmissionForm Form => SubmissionForm.Next(QuestionId, N);
}

/// <summary>One of the three suggested questions: the number is from 1 to 3.</summary>
internal sealed class Validator : AbstractValidator<Command>
{
    /// <summary>Declares the rule for the number of the suggestion.</summary>
    public Validator()
    {
        // The check is here and not on the route constraint: a number outside 1..3 must be the same 400 as any other bad input (ADR 0008).
        RuleFor(c => c.N)
            .InclusiveBetween(1, 3)
            .WithMessageKey(MessageKey.NextQuestionNumber.With());
    }
}

/// <summary>
/// Handler of <see cref="Command"/>: one AI call outside any transaction, then a short transaction that writes the answer (backend
/// standard, section 7).
/// </summary>
internal sealed class Handler(
    IQuestionAnswering answering, IAtlasDb db, IWriteTransactions transactions, TimeProvider time)
    : ICommandHandler<Command, QuestionView>
{
    /// <summary>First key of the advisory lock on one suggested question (the second is its number); see
    /// <c>IWriteTransaction</c>.</summary>
    private const int SuggestionLock = 3;

    /// <summary>Answers the suggested question and writes the answer, the route and the next questions.</summary>
    /// <param name="command">Which suggestion to ask.</param>
    /// <param name="ct">Cancels the work; the endpoint passes the application-stopping token (section 60).</param>
    /// <exception cref="NotFoundException">The parent question is not asked, or the suggestion does not exist.</exception>
    public async Task<QuestionView> Handle(Command command, CancellationToken ct)
    {
        // Only an asked question has suggestions worth following; a bare suggestion is not a parent.
        if (!await db.Questions.AnyAsync(q => q.Id == command.QuestionId && q.AskedAt != null, ct))
        {
            throw new NotFoundException(MessageKey.QuestionMissing.With(command.QuestionId));
        }

        // The suggestions are the children of the question; their ids give the stable order that N counts in.
        Question? suggested = await db.Questions
            .Where(q => q.ParentId == command.QuestionId)
            .OrderBy(q => q.Id)
            .Skip(command.N - 1)
            .FirstOrDefaultAsync(ct);
        if (suggested is null)
        {
            throw new NotFoundException(MessageKey.NextQuestionMissing.With(command.QuestionId, command.N));
        }

        // The slow part (seconds) runs before the transaction opens: a connection and a lock are never held while the AI answers (backend
        // standard, section 7).
        Answered answered = await answering.AnswerAsync(suggested.Body, ct);

        // What was read before the AI answered may be stale: two requests for the same suggestion can both find it
        // not asked. Under a lock of the suggestion it is read again, and the second request becomes a separate question.
        // Disposing without Commit rolls back, so any failure below leaves nothing; in a dry run Commit does nothing and the dry run rolls
        // back.
        await using IWriteTransaction transaction = await transactions.BeginAsync(ct);
        // The locks of the new names come first, the lock of the suggestion after them: one order for every question that writes.
        answered = await answering.LockNewNamesAsync(transaction, answered, ct);
        await transaction.LockAsync(SuggestionLock, suggested.Id, ct);
        // Reload, not a new query: the entity is already tracked and must show the state another request committed.
        await db.Entry(suggested).ReloadAsync(ct);

        Question question = suggested;
        // Somebody asked it while the AI was answering: this answer becomes a new question with the same text (clarification 6).
        if (suggested.AskedAt is not null)
        {
            question = new Question { Body = suggested.Body, ParentId = command.QuestionId };
            db.Questions.Add(question);
        }
        // The number of the submission goes into the row that becomes the asked question (clarification 17).
        SubmissionFingerprint.Stamp(command, question);
        // Everything is added to the context and written by one SaveChanges: the answer is all or nothing.
        IReadOnlyList<(RouteStep Step, Reconciliation Reconciliation)> steps = answering.Attach(question, answered, time.GetUtcNow());
        await db.SaveChangesAsync(ct);
        // The deadline may run out up to here; the commit that has begun is not cancelled (see AskQuestion).
        ct.ThrowIfCancellationRequested();
        await transaction.CommitAsync(CancellationToken.None);
        return answering.View(question, answered, steps);
    }
}
