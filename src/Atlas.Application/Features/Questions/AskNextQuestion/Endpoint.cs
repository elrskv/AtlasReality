using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Pipeline;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Questions.AskNextQuestion;

internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app) => app
        .MapPost("/api/questions/{id:int}/next/{n:int}", AskAsync)
        .WithName(nameof(AskNextQuestion))
        .ProducesProblems(
            StatusCodes.Status400BadRequest, StatusCodes.Status404NotFound, StatusCodes.Status502BadGateway, StatusCodes.Status504GatewayTimeout);

    private static async Task<Results<Ok<QuestionView>, ProblemHttpResult>> AskAsync(
        int id, int n, bool? dry, WriteMode mode, ISender sender, IHostApplicationLifetime lifetime)
    {
        mode.Request(dry);
        // Not the request's token: the client may leave, the answer is still written (section 60).
        var result = await sender.Send(new Command(id, n), lifetime.ApplicationStopping);
        return result.IsOk ? TypedResults.Ok(result.Value) : result.Failure!.ToProblem();
    }
}
