using Atlas.Application.Common.Endpoints;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Sky.GetSky;

/// <summary>Address <c>GET /api/sky</c>: the whole sky at once (spec B001, scenario 5).</summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapGet("/api/sky", GetAsync)
            .WithName(nameof(GetSky));
    }

    /// <summary>
    /// Returns the sky of the author: constellations of asked questions, their stars and the visited ones, and where the traveller stands.
    /// </summary>
    /// <param name="sender">MediatR's sender: runs the query through the pipeline into the handler (ADR 0002).</param>
    /// <param name="ct">Cancelled when the client leaves.</param>
    /// <response code="200">The sky snapshot.</response>
    private static async Task<Ok<SkySnapshot>> GetAsync(ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(), ct));
}
