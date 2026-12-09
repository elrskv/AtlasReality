using System.ComponentModel.DataAnnotations;
using Atlas.Service.Ai;
using Atlas.Service.Data;
using Atlas.Service.Domain;
using Atlas.Service.Domain.Reconciling;
using Atlas.Service.Platform;
using Atlas.Service.Platform.Endpoints;
using Atlas.Service.Platform.Errors;
using Atlas.Service.Platform.Input;
using Atlas.Service.Platform.Messaging;
using Atlas.Service.Platform.Pipeline;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Service.Features.Questions;

/// <summary>Scenarios 1 and 2: the author asks; the answer, the route and three next questions come back and are written.</summary>
public static class AskQuestion
{
    public sealed record Request([Required, StringLength(QuestionAnswering.MaxQuestion)] string Question);

    public sealed record Command(string Question) : ICommand<Result<QuestionView>>;

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapPost("/api/questions", async Task<Results<Ok<QuestionView>, ProblemHttpResult>> (
                Request request, bool? dry, WriteMode mode, ISender sender, IHostApplicationLifetime lifetime) =>
            {
                mode.Request(dry);
                // Not the request's token: the client may leave, the answer is still written (section 60).
                var result = await sender.Send(new Command(request.Question), lifetime.ApplicationStopping);
                return result.IsOk ? TypedResults.Ok(result.Value) : result.Failure!.ToProblem();
            })
            .WithName(nameof(AskQuestion))
            .ProducesProblems(StatusCodes.Status400BadRequest, StatusCodes.Status502BadGateway, StatusCodes.Status504GatewayTimeout);
    }

    internal sealed class Handler(IAiGateway ai, NameReconciler reconciler, AtlasReadDbContext read, AtlasDbContext db, TimeProvider time)
        : ICommandHandler<Command, Result<QuestionView>>
    {
        public async Task<Result<QuestionView>> Handle(Command command, CancellationToken ct)
        {
            var text = HumanText.Clean(command.Question, QuestionAnswering.MaxQuestion);
            if (text.Length == 0)
                return new Failure(ProblemCode.InvalidInput, "Вопрос пуст.");

            var answered = await new QuestionAnswering(ai, reconciler, read).AnswerAsync(text, ct);
            if (!answered.IsOk)
                return answered.Failure!;

            var question = new Question { Body = text };
            db.Questions.Add(question);
            var steps = QuestionAnswering.Attach(db, question, answered.Value, time.GetUtcNow());
            await db.SaveChangesAsync(ct);
            return QuestionAnswering.View(question, answered.Value, steps);
        }
    }
}
