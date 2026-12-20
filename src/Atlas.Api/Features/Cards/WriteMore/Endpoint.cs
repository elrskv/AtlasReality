using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.WriteMore;
using Atlas.Infrastructure.Persistence;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Api.Features.Cards.WriteMore;

/// <summary>Address <c>POST /api/knowledge/{id}/card/more</c>: one more paragraph of the card (spec B003, UC-5).</summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapPost("/api/knowledge/{id:int}/card/more", WriteAsync)
            .WithName(nameof(WriteMore))
            .ProducesProblems(
                StatusCodes.Status403Forbidden,
                StatusCodes.Status404NotFound,
                StatusCodes.Status409Conflict,
                StatusCodes.Status502BadGateway,
                StatusCodes.Status504GatewayTimeout);
    }

    /// <summary>Extends a card with one more paragraph and up to two more ways; a card extended already is returned as it is.</summary>
    /// <param name="id">The knowledge number.</param>
    /// <param name="dry">True for a dry run: everything is done and answered, nothing stays in the database.</param>
    /// <param name="mode">The write mode of this request; <c>dry</c> is recorded in it.</param>
    /// <param name="copy">Tells whether the database is a copy: a dry run is allowed only on a copy.</param>
    /// <param name="sender">MediatR's sender: runs the command through the pipeline into the handler (ADR 0002).</param>
    /// <param name="lifetime">Gives the token of the application stopping, used instead of the request's.</param>
    /// <param name="ct">The request's token: it cancels only the read of the copy mark, before any command starts.</param>
    /// <response code="200">The knowledge with its extended card, as the knowledge is read afterwards.</response>
    /// <response code="403">
    /// forbidden-origin: the request came from a foreign site; dry-run-forbidden: dry=true on a database that is not a copy.
    /// </response>
    /// <response code="404">not-found: there is no such knowledge; card-missing: it has no card yet.</response>
    /// <response code="409">
    /// card-in-progress: the card of this knowledge is being written now; links-in-progress: its links are being searched for now.
    /// </response>
    /// <response code="502">The AI could not be reached or answered in a wrong form.</response>
    /// <response code="504">The AI did not answer in time.</response>
    private static async Task<Ok<WrittenKnowledgeView>> WriteAsync(
        int id, bool? dry, WriteMode mode, IDatabaseCopy copy, ISender sender, IHostApplicationLifetime lifetime, CancellationToken ct)
    {
        await mode.RequestAsync(dry, copy, ct);
        // Not the request's token: the client may leave, the card is still extended (section 60).
        return TypedResults.Ok(await sender.Send(new Command(id), lifetime.ApplicationStopping));
    }
}
