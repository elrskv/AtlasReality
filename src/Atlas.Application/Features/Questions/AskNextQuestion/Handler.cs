using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Domain;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions.AskNextQuestion;

internal sealed class Handler(
    IQuestionAnswering answering, IAtlasDb db, IWriteTransactions transactions, TimeProvider time)
    : ICommandHandler<Command, Result<QuestionView>>
{
    /// <summary>First key of the advisory lock on one suggested question (the second is its number); visits use 1, test runs 2.</summary>
    private const int SuggestionLock = 3;

    public async Task<Result<QuestionView>> Handle(Command command, CancellationToken ct)
    {
        if (command.N is < 1 or > 3)
            return new Failure(ProblemCode.InvalidInput, "Следующих вопросов три: номер от 1 до 3.");
        if (!await db.Questions.AnyAsync(q => q.Id == command.QuestionId && q.AskedAt != null, ct))
            return new Failure(ProblemCode.NotFound, $"Вопроса {command.QuestionId} нет.");

        var suggested = await db.Questions
            .Where(q => q.ParentId == command.QuestionId)
            .OrderBy(q => q.Id)
            .Skip(command.N - 1)
            .FirstOrDefaultAsync(ct);
        if (suggested is null)
            return new Failure(ProblemCode.NotFound, $"У вопроса {command.QuestionId} нет следующего вопроса {command.N}.");

        var answered = await answering.AnswerAsync(suggested.Body, ct);
        if (!answered.IsOk)
            return answered.Failure!;

        // What was read before the AI answered may be stale: two requests for the same suggestion can both find it
        // not asked. Under a lock of the suggestion it is read again, and the second request becomes a separate question.
        await using var transaction = await transactions.BeginAsync(ct);
        await transaction.LockAsync(SuggestionLock, suggested.Id, ct);
        await db.Entry(suggested).ReloadAsync(ct);

        var question = suggested;
        if (suggested.AskedAt is not null)
        {
            question = new Question { Body = suggested.Body, ParentId = command.QuestionId };
            db.Questions.Add(question);
        }
        var steps = answering.Attach(db, question, answered.Value, time.GetUtcNow());
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return answering.View(question, answered.Value, steps);
    }
}
