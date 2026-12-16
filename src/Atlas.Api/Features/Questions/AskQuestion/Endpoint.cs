using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.AskQuestion;
using Atlas.Infrastructure.Persistence;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Atlas.Api.Features.Questions.AskQuestion;

/// <summary>Address <c>POST /api/questions</c>: the author asks a question (spec B001, scenarios 1 and 2).</summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapPost("/api/questions", AskAsync)
            .WithName(nameof(AskQuestion))
            .ProducesProblems(
                StatusCodes.Status400BadRequest,
                StatusCodes.Status403Forbidden,
                StatusCodes.Status409Conflict,
                StatusCodes.Status422UnprocessableEntity,
                StatusCodes.Status502BadGateway,
                StatusCodes.Status504GatewayTimeout);
    }

    /// <summary>Asks a question and gets the answer, a route of knowledge and three next questions; everything is written.</summary>
    /// <param name="request">The question text.</param>
    /// <param name="idempotencyKey">
    /// The number of this submission, a UUID the sky makes for each send. With it a retry gets the written question instead of a second
    /// one, and the answer can be found by it after the connection dropped. Optional: without it every request is a new question.
    /// </param>
    /// <param name="dry">True for a dry run: everything is done and answered, nothing stays in the database.</param>
    /// <param name="mode">The write mode of this request; <c>dry</c> is recorded in it.</param>
    /// <param name="copy">Tells whether the database is a copy: a dry run is allowed only on a copy.</param>
    /// <param name="sender">MediatR's sender: runs the command through the pipeline into the handler (ADR 0002).</param>
    /// <param name="lifetime">Gives the token of the application stopping, used instead of the request's.</param>
    /// <param name="ct">The request's token: it cancels only the read of the copy mark, before any command starts.</param>
    /// <response code="200">The question with its answer, route and next questions.</response>
    /// <response code="400">The question is empty or too long.</response>
    /// <response code="403">
    /// forbidden-origin: the request came from a foreign site; dry-run-forbidden: dry=true on a database that is not a copy.
    /// </response>
    /// <response code="409">question-in-progress: the same submission is being answered now; ask again later.</response>
    /// <response code="422">submission-mismatch: the number belongs to another question.</response>
    /// <response code="502">The AI could not be reached or answered in a wrong form.</response>
    /// <response code="504">The AI did not answer in time.</response>
    private static async Task<Ok<QuestionView>> AskAsync(
        Request request,
        [FromHeader(Name = SubmissionHeader.Name)] string? idempotencyKey,
        bool? dry,
        WriteMode mode,
        IDatabaseCopy copy,
        ISender sender,
        IHostApplicationLifetime lifetime,
        CancellationToken ct)
    {
        await mode.RequestAsync(dry, copy, ct);
        Guid? submissionId = SubmissionHeader.Parse(idempotencyKey);
        // Not the request's token: the client may leave, the answer is still written (section 60).
        return TypedResults.Ok(await sender.Send(new Command(request.Question, submissionId), lifetime.ApplicationStopping));
    }
}
