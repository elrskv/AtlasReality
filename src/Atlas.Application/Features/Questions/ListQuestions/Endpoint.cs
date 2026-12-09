using System.ComponentModel.DataAnnotations;
using Atlas.Application.Common.Endpoints;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Questions.ListQuestions;

internal sealed class Endpoint : IEndpoint
{
    private const int DefaultSize = 50;

    public static void Map(IEndpointRouteBuilder app) => app
        .MapGet("/api/questions", ListAsync)
        .WithName(nameof(ListQuestions))
        .ProducesProblems(StatusCodes.Status400BadRequest);

    private static async Task<Ok<IReadOnlyList<QuestionSummary>>> ListAsync(
        [Range(1, int.MaxValue)] int? page, [Range(1, 200)] int? size, ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(page ?? 1, size ?? DefaultSize), ct));
}
