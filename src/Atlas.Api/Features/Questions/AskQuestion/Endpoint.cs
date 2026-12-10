using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.AskQuestion;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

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
                StatusCodes.Status502BadGateway,
                StatusCodes.Status504GatewayTimeout);
    }

    /// <summary>Asks a question and gets the answer, a route of knowledge and three next questions; everything is written.</summary>
    /// <param name="request">The question text.</param>
    /// <param name="dry">True for a dry run: everything is done and answered, nothing stays in the database.</param>
    /// <param name="mode">The write mode of this request; <c>dry</c> is recorded in it.</param>
    /// <param name="sender">MediatR's sender: runs the command through the pipeline into the handler (ADR 0002).</param>
    /// <param name="lifetime">Gives the token of the application stopping, used instead of the request's.</param>
    /// <response code="200">The question with its answer, route and next questions.</response>
    /// <response code="400">The question is empty or too long.</response>
    /// <response code="403">forbidden-origin: the request came from a foreign site.</response>
    /// <response code="502">The AI could not be reached or answered in a wrong form.</response>
    /// <response code="504">The AI did not answer in time.</response>
    private static async Task<Ok<QuestionView>> AskAsync(
        Request request, bool? dry, WriteMode mode, ISender sender, IHostApplicationLifetime lifetime)
    {
        mode.Request(dry);
        // Not the request's token: the client may leave, the answer is still written (section 60).
        return TypedResults.Ok(await sender.Send(new Command(request.Question), lifetime.ApplicationStopping));
    }
}
