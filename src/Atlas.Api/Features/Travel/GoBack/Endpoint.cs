using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Travel;
using Atlas.Application.Features.Travel.GoBack;
using Atlas.Infrastructure.Persistence;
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
    /// <param name="dry">
    /// True for a dry run: allowed only on a copy of the database, refused on any other. Nothing here is written to the database, so
    /// the step is the same.
    /// </param>
    /// <param name="mode">The write mode of this request; <c>dry</c> is recorded in it.</param>
    /// <param name="copy">Tells whether the database is a copy: a dry run is allowed only on a copy.</param>
    /// <param name="sender">MediatR's sender: runs the command through the pipeline into the handler (ADR 0002).</param>
    /// <param name="ct">Cancelled when the client leaves.</param>
    /// <response code="200">The trail after the step and the knowledge arrived at.</response>
    /// <response code="403">
    /// forbidden-origin: the request came from a foreign site; dry-run-forbidden: dry=true on a database that is not a copy.
    /// </response>
    /// <response code="409">Nothing is behind: the trail has fewer than two steps.</response>
    private static async Task<Ok<Arrival>> BackAsync(bool? dry, WriteMode mode, IDatabaseCopy copy, ISender sender, CancellationToken ct)
    {
        // Like on every write address; the trail moves anyway (plan B001, "След").
        await mode.RequestAsync(dry, copy, ct);
        return TypedResults.Ok(await sender.Send(new Command(), ct));
    }
}
