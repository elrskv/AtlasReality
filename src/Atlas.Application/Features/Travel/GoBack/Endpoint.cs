using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Errors;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Travel.GoBack;

internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app) => app
        .MapPost("/api/trail/back", BackAsync)
        .WithName(nameof(GoBack))
        .ProducesProblems(StatusCodes.Status409Conflict);

    private static async Task<Results<Ok<Arrival>, ProblemHttpResult>> BackAsync(bool? dry, ISender sender, CancellationToken ct)
    {
        // dry is accepted like on every write address; the trail moves anyway (plan B001, "След").
        _ = dry;
        var result = await sender.Send(new Command(), ct);
        return result.IsOk ? TypedResults.Ok(result.Value) : result.Failure!.ToProblem();
    }
}
