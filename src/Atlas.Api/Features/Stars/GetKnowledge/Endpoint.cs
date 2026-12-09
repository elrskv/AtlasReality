using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Features.Stars;
using Atlas.Application.Features.Stars.GetKnowledge;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Api.Features.Stars.GetKnowledge;

/// <summary>Address <c>GET /api/knowledge/{id}</c>: a knowledge as the sky shows it (spec B001, scenario 3).</summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapGet("/api/knowledge/{id:int}", GetAsync)
            .WithName(nameof(GetKnowledge))
            .ProducesProblems(StatusCodes.Status404NotFound);
    }

    /// <summary>Returns a knowledge with its kind, areas, article start, ways, fog and card.</summary>
    /// <param name="id">The knowledge number.</param>
    /// <param name="sender">MediatR's sender: runs the query through the pipeline into the handler (ADR 0002).</param>
    /// <param name="ct">Cancelled when the client leaves.</param>
    /// <response code="200">The knowledge.</response>
    /// <response code="404">There is no such knowledge.</response>
    private static async Task<Ok<KnowledgeView>> GetAsync(int id, ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(id), ct));
}
