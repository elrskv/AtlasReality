using Atlas.Application.Common.Endpoints;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Questions.GetQuestion;

/// <summary>
/// Address <c>GET /api/questions/{id}</c>: an asked question read back (spec B001, "Адреса"). Also how the sky finds an answer that was
/// written after the client left (section 60).
/// </summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app) => app
        .MapGet("/api/questions/{id:int}", GetAsync)
        .WithName(nameof(GetQuestion))
        .ProducesProblems(StatusCodes.Status404NotFound);

    /// <summary>Returns an asked question with its answer, route and next questions.</summary>
    /// <param name="id">The question id.</param>
    /// <param name="sender">MediatR's sender: runs the query through the pipeline into the handler (ADR 0002).</param>
    /// <param name="ct">Cancelled when the client leaves.</param>
    /// <response code="200">The question with its answer, route and next questions.</response>
    /// <response code="404">There is no such asked question.</response>
    private static async Task<Ok<QuestionView>> GetAsync(int id, ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(id), ct));
}
