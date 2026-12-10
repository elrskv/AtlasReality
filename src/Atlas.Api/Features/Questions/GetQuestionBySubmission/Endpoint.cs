using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.GetQuestionBySubmission;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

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
            .MapGet("/api/questions/by-submission/{submissionId}", GetAsync)
            .WithName(nameof(GetQuestionBySubmission))
            // The number is a string for the router so that a wrong one is the 400 of every address with this number, not a missing
            // address; the description still says uuid.
            .AddOpenApiOperationTransformer(DescribeAsUuid)
            .ProducesProblems(StatusCodes.Status400BadRequest, StatusCodes.Status404NotFound, StatusCodes.Status409Conflict);
    }

    /// <summary>
    /// Returns the question that was asked with this number of submission, with its answer, route and next questions. Never cached: the
    /// 404 means only that nothing is written yet, and the same address answers 200 a moment later.
    /// </summary>
    /// <param name="submissionId">
    /// The number of the submission, the <c>Idempotency-Key</c> the question was sent with: a UUID in its usual form, in any letter case.
    /// </param>
    /// <param name="sender">MediatR's sender: runs the query through the pipeline into the handler (ADR 0002).</param>
    /// <param name="response">The response, to forbid caching of every answer, errors included.</param>
    /// <param name="ct">Cancelled when the client leaves.</param>
    /// <response code="200">The question with its answer, route and next questions.</response>
    /// <response code="400">invalid-input: the number is not a UUID.</response>
    /// <response code="404">not-found: no question has this number; it may be on its way, look again.</response>
    /// <response code="409">question-in-progress: the question is being answered now; look again later.</response>
    private static async Task<Ok<QuestionView>> GetAsync(string submissionId, ISender sender, HttpResponse response, CancellationToken ct)
    {
        // In OnStarting, not set now: the exception handler clears the headers of the response when it writes a 400, a 404 or a 409,
        // and this runs when the first byte is about to go, after that.
        response.OnStarting(NoStore, response);
        // Read exactly like the header of the two addresses that ask a question.
        Guid number = SubmissionHeader.Parse(submissionId)!.Value;
        return TypedResults.Ok(await sender.Send(new Query(number), ct));
    }

    private static Task DescribeAsUuid(OpenApiOperation operation, OpenApiOperationTransformerContext context, CancellationToken ct)
    {
        foreach (IOpenApiParameter parameter in operation.Parameters ?? [])
        {
            if (parameter.Name == "submissionId" && parameter.Schema is OpenApiSchema schema)
            {
                schema.Format = "uuid";
            }
        }

        return Task.CompletedTask;
    }

    private static Task NoStore(object state)
    {
        ((HttpResponse)state).Headers.CacheControl = "no-store";
        return Task.CompletedTask;
    }
}
