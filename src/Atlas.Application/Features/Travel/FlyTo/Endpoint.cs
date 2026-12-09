using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Pipeline;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Travel.FlyTo;

internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app) => app
        .MapPost("/api/trail/flights", FlyAsync)
        .WithName(nameof(FlyTo))
        .ProducesProblems(StatusCodes.Status400BadRequest, StatusCodes.Status404NotFound);

    private static async Task<Results<Ok<Arrival>, ProblemHttpResult>> FlyAsync(
        Request request, bool? dry, WriteMode mode, ISender sender, CancellationToken ct)
    {
        mode.Request(dry);
        var result = await sender.Send(new Command(request.To), ct);
        return result.IsOk ? TypedResults.Ok(result.Value) : result.Failure!.ToProblem();
    }
}
