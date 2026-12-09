using Atlas.Application.Common.Endpoints;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Questions.GetQuestion;

internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app) => app
        .MapGet("/api/questions/{id:int}", GetAsync)
        .WithName(nameof(GetQuestion))
        .ProducesProblems(StatusCodes.Status404NotFound);

    private static async Task<Ok<QuestionView>> GetAsync(int id, ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(id), ct));
}
