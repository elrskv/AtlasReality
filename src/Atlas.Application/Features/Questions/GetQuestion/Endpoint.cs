using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Errors;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Questions.GetQuestion;

internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app) => app
        .MapGet("/api/questions/{id:int}", GetAsync)
        .WithName(nameof(GetQuestion))
        .ProducesProblems(StatusCodes.Status404NotFound);

    private static async Task<Results<Ok<QuestionView>, ProblemHttpResult>> GetAsync(int id, ISender sender, CancellationToken ct) =>
        await sender.Send(new Query(id), ct) is { } question
            ? TypedResults.Ok(question)
            : new Failure(ProblemCode.NotFound, $"Вопроса {id} нет.").ToProblem();
}
