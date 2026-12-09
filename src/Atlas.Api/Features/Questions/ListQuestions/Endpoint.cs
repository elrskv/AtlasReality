using System.ComponentModel.DataAnnotations;
using Atlas.Api.Platform.Endpoints;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.ListQuestions;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Api.Features.Questions.ListQuestions;

/// <summary>
/// Address <c>GET /api/questions</c>: the asked questions, newest first (spec B001, "Адреса").
/// The sky finds an answer written after the client left here, by the question text (section 60).
/// </summary>
internal sealed class Endpoint : IEndpoint
{
    /// <summary>Page size when the client names none.</summary>
    private const int DefaultSize = 50;

    /// <inheritdoc />
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapGet("/api/questions", ListAsync)
            .WithName(nameof(ListQuestions))
            .ProducesProblems(StatusCodes.Status400BadRequest);
    }

    /// <summary>Lists the asked questions, newest first, by pages; suggested but not asked questions are not in it.</summary>
    /// <param name="page">Page number from 1; 1 when absent.</param>
    /// <param name="size">Page size from 1 to 200; 50 when absent.</param>
    /// <param name="sender">MediatR's sender: runs the query through the pipeline into the handler (ADR 0002).</param>
    /// <param name="ct">Cancelled when the client leaves.</param>
    /// <response code="200">One page of questions.</response>
    /// <response code="400">The page or the size is out of range.</response>
    private static async Task<Ok<IReadOnlyList<QuestionSummary>>> ListAsync(
        [Range(1, int.MaxValue)] int? page, [Range(1, 200)] int? size, ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(page ?? 1, size ?? DefaultSize), ct));
}
