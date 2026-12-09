using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Questions;

/// <summary>An asked question with its answer, route and next questions.</summary>
public static class GetQuestion
{
    public sealed record Query(int Id) : IQuery<QuestionView?>;

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapGet("/api/questions/{id:int}", async Task<Results<Ok<QuestionView>, ProblemHttpResult>> (int id, ISender sender, CancellationToken ct) =>
                await sender.Send(new Query(id), ct) is { } question
                    ? TypedResults.Ok(question)
                    : new Failure(ProblemCode.NotFound, $"Вопроса {id} нет.").ToProblem())
            .WithName(nameof(GetQuestion))
            .ProducesProblems(StatusCodes.Status404NotFound);
    }

    internal sealed class Handler(IAtlasReadDb db) : IQueryHandler<Query, QuestionView?>
    {
        public Task<QuestionView?> Handle(Query query, CancellationToken ct) => QuestionReader.ReadAsync(db, query.Id, ct);
    }
}
