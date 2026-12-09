using Atlas.Service.Ai;
using Atlas.Service.Data;
using Atlas.Service.Domain;
using Atlas.Service.Domain.Reconciling;
using Atlas.Service.Platform;
using Atlas.Service.Platform.Endpoints;
using Atlas.Service.Platform.Errors;
using Atlas.Service.Platform.Messaging;
using Atlas.Service.Platform.Pipeline;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Service.Features.Questions;

/// <summary>
/// Asking one of the three questions suggested after an answer. Not asked yet - the answer and the route go into the same
/// row; asked already - a new question with the same text (clarification 6).
/// </summary>
public static class AskNextQuestion
{
    public sealed record Command(int QuestionId, int N) : ICommand<Result<QuestionView>>;

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapPost("/api/questions/{id:int}/next/{n:int}", async Task<Results<Ok<QuestionView>, ProblemHttpResult>> (
                int id, int n, bool? dry, WriteMode mode, ISender sender, IHostApplicationLifetime lifetime) =>
            {
                mode.Request(dry);
                var result = await sender.Send(new Command(id, n), lifetime.ApplicationStopping);
                return result.IsOk ? TypedResults.Ok(result.Value) : result.Failure!.ToProblem();
            })
            .WithName(nameof(AskNextQuestion))
            .ProducesProblems(StatusCodes.Status400BadRequest, StatusCodes.Status404NotFound, StatusCodes.Status502BadGateway, StatusCodes.Status504GatewayTimeout);
    }

    internal sealed class Handler(
        IAiGateway ai, NameReconciler reconciler, AtlasReadDbContext read, AtlasDbContext db, DryRunInterceptor transactions, TimeProvider time)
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

            var answered = await new QuestionAnswering(ai, reconciler, read).AnswerAsync(suggested.Body, ct);
            if (!answered.IsOk)
                return answered.Failure!;

            // What was read before the AI answered may be stale: two requests for the same suggestion can both find it
            // not asked. Under a lock of the suggestion it is read again, and the second request becomes a separate question.
            await using var transaction = await transactions.BeginAsync(db, ct);
            await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({SuggestionLock}, {suggested.Id})", ct);
            await db.Entry(suggested).ReloadAsync(ct);

            var question = suggested;
            if (suggested.AskedAt is not null)
            {
                question = new Question { Body = suggested.Body, ParentId = command.QuestionId };
                db.Questions.Add(question);
            }
            var steps = QuestionAnswering.Attach(db, question, answered.Value, time.GetUtcNow());
            await db.SaveChangesAsync(ct);
            if (transaction is not null)
                await transaction.CommitAsync(ct);
            return QuestionAnswering.View(question, answered.Value, steps);
        }
    }
}
