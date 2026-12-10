using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.GetQuestionBySubmission;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Api.Features.Questions.GetQuestionBySubmission;

/// <summary>
/// Address <c>GET /api/questions/by-submission/{submissionId}</c>: the question asked with a number of submission, found after a dropped
/// connection (spec B001, clarification 17).
/// </summary>
internal sealed class Endpoint : IEndpoint
{
    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapGet("/api/questions/by-submission/{submissionId:guid}", GetAsync)
            .WithName(nameof(GetQuestionBySubmission))
            .ProducesProblems(StatusCodes.Status404NotFound, StatusCodes.Status409Conflict);
    }

    /// <summary>
    /// Returns the question that was asked with this number of submission, with its answer, route and next questions. Never cached: the
    /// 404 means only that nothing is written yet, and the same address answers 200 a moment later.
    /// </summary>
    /// <param name="submissionId">The number of the submission, the <c>Idempotency-Key</c> the question was sent with.</param>
    /// <param name="sender">MediatR's sender: runs the query through the pipeline into the handler (ADR 0002).</param>
    /// <param name="response">The response, to forbid caching of every answer, errors included.</param>
    /// <param name="ct">Cancelled when the client leaves.</param>
    /// <response code="200">The question with its answer, route and next questions.</response>
    /// <response code="404">not-found: no question has this number; it may be on its way, look again.</response>
    /// <response code="409">question-in-progress: the question is being answered now; look again later.</response>
    private static async Task<Ok<QuestionView>> GetAsync(Guid submissionId, ISender sender, HttpResponse response, CancellationToken ct)
    {
        // In OnStarting, not set now: the exception handler clears the headers of the response when it writes a 404 or a 409, and this
        // runs when the first byte is about to go, after that.
        response.OnStarting(NoStore, response);
        return TypedResults.Ok(await sender.Send(new Query(submissionId), ct));
    }

    private static Task NoStore(object state)
    {
        ((HttpResponse)state).Headers.CacheControl = "no-store";
        return Task.CompletedTask;
    }
}
