using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Stars;

/// <summary>Scenario 3: a knowledge with its kind, areas, article start, ways, fog and card.</summary>
public static class GetKnowledge
{
    public sealed record Query(int Id) : IQuery<KnowledgeView?>;

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapGet("/api/knowledge/{id:int}", async Task<Results<Ok<KnowledgeView>, ProblemHttpResult>> (int id, ISender sender, CancellationToken ct) =>
                await sender.Send(new Query(id), ct) is { } knowledge
                    ? TypedResults.Ok(knowledge)
                    : new Failure(ProblemCode.NotFound, $"Знания {id} нет.").ToProblem())
            .WithName(nameof(GetKnowledge))
            .ProducesProblems(StatusCodes.Status404NotFound);
    }

    internal sealed class Handler(IKnowledgeReader reader) : IQueryHandler<Query, KnowledgeView?>
    {
        public Task<KnowledgeView?> Handle(Query query, CancellationToken ct) => reader.ReadAsync(query.Id, ct);
    }
}
