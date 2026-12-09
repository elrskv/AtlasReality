using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Errors;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Stars.GetKnowledge;

internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app) => app
        .MapGet("/api/knowledge/{id:int}", GetAsync)
        .WithName(nameof(GetKnowledge))
        .ProducesProblems(StatusCodes.Status404NotFound);

    private static async Task<Results<Ok<KnowledgeView>, ProblemHttpResult>> GetAsync(int id, ISender sender, CancellationToken ct) =>
        await sender.Send(new Query(id), ct) is { } knowledge
            ? TypedResults.Ok(knowledge)
            : new Failure(ProblemCode.NotFound, $"Знания {id} нет.").ToProblem();
}
