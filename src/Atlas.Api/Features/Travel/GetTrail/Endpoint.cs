using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Features.Travel;
using Atlas.Application.Features.Travel.GetTrail;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Api.Features.Travel.GetTrail;

/// <summary>Address <c>GET /api/trail</c>: where the traveller stands (spec B001, "Адреса").</summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapGet("/api/trail", GetAsync)
            .WithName(nameof(GetTrail));
    }

    /// <summary>Returns the trail of this session: where the traveller stands and where they came from.</summary>
    /// <param name="sender">MediatR's sender: runs the query through the pipeline into the handler (ADR 0002).</param>
    /// <param name="ct">Cancelled when the client leaves.</param>
    /// <response code="200">The two top steps of the trail; both null before the first flight.</response>
    private static async Task<Ok<TrailView>> GetAsync(ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(), ct));
}
