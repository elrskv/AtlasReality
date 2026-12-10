using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Features.Travel;
using Atlas.Application.Features.Travel.GoBack;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Api.Features.Travel.GoBack;

/// <summary>Address <c>POST /api/trail/back</c>: a step back along the trail (spec B001, "Адреса").</summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapPost("/api/trail/back", BackAsync)
            .WithName(nameof(GoBack))
            .ProducesProblems(StatusCodes.Status403Forbidden, StatusCodes.Status409Conflict);
    }

    /// <summary>Goes back to the star the traveller came from; writes only the session trail.</summary>
    /// <param name="dry">Accepted like on every write address and ignored: nothing here is written to the database.</param>
    /// <param name="sender">MediatR's sender: runs the command through the pipeline into the handler (ADR 0002).</param>
    /// <param name="ct">Cancelled when the client leaves.</param>
    /// <response code="200">The trail after the step and the knowledge arrived at.</response>
    /// <response code="403">forbidden-origin: the request came from a foreign site.</response>
    /// <response code="409">Nothing is behind: the trail has fewer than two steps.</response>
    private static async Task<Ok<Arrival>> BackAsync(bool? dry, ISender sender, CancellationToken ct)
    {
        // dry is accepted like on every write address; the trail moves anyway (plan B001, "След").
        _ = dry;
        return TypedResults.Ok(await sender.Send(new Command(), ct));
    }
}
