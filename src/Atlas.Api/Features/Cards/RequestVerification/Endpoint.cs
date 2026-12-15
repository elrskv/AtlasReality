using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.RequestVerification;
using Atlas.Infrastructure.Persistence;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Api.Features.Cards.RequestVerification;

/// <summary>Address <c>POST /api/knowledge/{id}/card/verification</c>: check the card again (spec B003, UC-4).</summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapPost("/api/knowledge/{id:int}/card/verification", RequestAsync)
            .WithName(nameof(RequestVerification))
            .ProducesProblems(StatusCodes.Status403Forbidden, StatusCodes.Status404NotFound, StatusCodes.Status409Conflict);
    }

    /// <summary>Puts the card of a knowledge in the queue of the second pass; the check itself runs in the background.</summary>
    /// <param name="id">The knowledge number.</param>
    /// <param name="dry">True is refused: the address has no dry run, and answers as an instance that cannot write does.</param>
    /// <param name="mode">The write mode of this request; <c>dry</c> is recorded in it.</param>
    /// <param name="copy">Tells whether the database is a copy: a dry run is asked only on a copy.</param>
    /// <param name="sender">MediatR's sender: runs the command through the pipeline into the handler (ADR 0002).</param>
    /// <param name="ct">Cancelled when the client leaves; putting a card in the queue is short.</param>
    /// <response code="200">The card is already checked by the AI; nothing was done, there is no body.</response>
    /// <response code="202">The card waits for its check or is being checked; there is no body, read the state by the knowledge.</response>
    /// <response code="403">
    /// forbidden-origin: the request came from a foreign site; dry-run-forbidden: dry=true on a database that is not a copy.
    /// </response>
    /// <response code="404">not-found: there is no such knowledge; card-missing: it has no card yet.</response>
    /// <response code="409">verification-off: the instance cannot write, or dry=true; verification-cap: the daily cap is spent.</response>
    private static async Task<Results<Accepted, Ok>> RequestAsync(
        int id, bool? dry, WriteMode mode, IDatabaseCopy copy, ISender sender, CancellationToken ct)
    {
        await mode.RequestAsync(dry, copy, ct);
        VerificationRequested result = await sender.Send(new Command(id), ct);
        return result == VerificationRequested.AlreadyVerified ? TypedResults.Ok() : TypedResults.Accepted((string?)null);
    }
}
