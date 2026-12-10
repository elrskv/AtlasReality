using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Travel;
using Atlas.Application.Features.Travel.FlyTo;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Api.Features.Travel.FlyTo;

/// <summary>Address <c>POST /api/trail/flights</c>: a flight to a star (spec B001, scenario 4).</summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapPost("/api/trail/flights", FlyAsync)
            .WithName(nameof(FlyTo))
            .ProducesProblems(StatusCodes.Status400BadRequest, StatusCodes.Status403Forbidden, StatusCodes.Status404NotFound);
    }

    /// <summary>Flies to a knowledge: returns the trail and the knowledge, and writes a visit when it is the first entry.</summary>
    /// <param name="request">The knowledge to fly to.</param>
    /// <param name="dry">
    /// True for a dry run: the visit is written and rolled back; the session trail still moves (spec B001, "След").
    /// </param>
    /// <param name="mode">The write mode of this request; <c>dry</c> is recorded in it.</param>
    /// <param name="sender">MediatR's sender: runs the command through the pipeline into the handler (ADR 0002).</param>
    /// <param name="ct">Cancelled when the client leaves; a flight is short, so unlike a question it does not outlive the client.</param>
    /// <response code="200">The trail after the flight and the knowledge arrived at.</response>
    /// <response code="400">The body is missing or unreadable.</response>
    /// <response code="403">forbidden-origin: the request came from a foreign site.</response>
    /// <response code="404">There is no such knowledge.</response>
    private static async Task<Ok<Arrival>> FlyAsync(
        Request request, bool? dry, WriteMode mode, ISender sender, CancellationToken ct)
    {
        mode.Request(dry);
        return TypedResults.Ok(await sender.Send(new Command(request.To), ct));
    }
}
