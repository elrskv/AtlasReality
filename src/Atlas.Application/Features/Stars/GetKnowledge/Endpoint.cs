using Atlas.Application.Common.Endpoints;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Stars.GetKnowledge;

internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app) => app
        .MapGet("/api/knowledge/{id:int}", GetAsync)
        .WithName(nameof(GetKnowledge))
        .ProducesProblems(StatusCodes.Status404NotFound);

    private static async Task<Ok<KnowledgeView>> GetAsync(int id, ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(id), ct));
}
