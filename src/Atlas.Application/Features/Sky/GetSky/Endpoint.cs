using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;
using Atlas.Application.Common.Endpoints;

namespace Atlas.Application.Features.Sky.GetSky;

internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app) => app
        .MapGet("/api/sky", GetAsync)
        .WithName(nameof(GetSky));

    private static async Task<Ok<SkySnapshot>> GetAsync(ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(), ct));
}
