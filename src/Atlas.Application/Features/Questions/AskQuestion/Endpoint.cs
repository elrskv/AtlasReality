using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Pipeline;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Questions.AskQuestion;

internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app) => app
        .MapPost("/api/questions", AskAsync)
        .WithName(nameof(AskQuestion))
        .ProducesProblems(StatusCodes.Status400BadRequest, StatusCodes.Status502BadGateway, StatusCodes.Status504GatewayTimeout);

    private static async Task<Ok<QuestionView>> AskAsync(
        Request request, bool? dry, WriteMode mode, ISender sender, IHostApplicationLifetime lifetime)
    {
        mode.Request(dry);
        // Not the request's token: the client may leave, the answer is still written (section 60).
        return TypedResults.Ok(await sender.Send(new Command(request.Question), lifetime.ApplicationStopping));
    }
}
