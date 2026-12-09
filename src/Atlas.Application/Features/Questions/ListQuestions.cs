using System.ComponentModel.DataAnnotations;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Messaging;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions;

/// <summary>Asked questions, newest first, by pages. Suggested but not asked ones are not in it.</summary>
public static class ListQuestions
{
    public const int DefaultSize = 50;

    public sealed record Query(int Page, int Size) : IQuery<IReadOnlyList<QuestionSummary>>;

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapGet("/api/questions", async Task<Ok<IReadOnlyList<QuestionSummary>>> (
                [Range(1, int.MaxValue)] int? page, [Range(1, 200)] int? size, ISender sender, CancellationToken ct) =>
                TypedResults.Ok(await sender.Send(new Query(page ?? 1, size ?? DefaultSize), ct)))
            .WithName(nameof(ListQuestions))
            .ProducesProblems(StatusCodes.Status400BadRequest);
    }

    internal sealed class Handler(IAtlasReadDb db) : IQueryHandler<Query, IReadOnlyList<QuestionSummary>>
    {
        public async Task<IReadOnlyList<QuestionSummary>> Handle(Query query, CancellationToken ct) => await db.Questions
            .Where(q => q.AskedAt != null)
            .OrderByDescending(q => q.AskedAt)
            .ThenByDescending(q => q.Id)
            .Skip((query.Page - 1) * query.Size)
            .Take(query.Size)
            .Select(q => new QuestionSummary(q.Id, q.Body, q.AskedAt!.Value))
            .ToListAsync(ct);
    }
}
