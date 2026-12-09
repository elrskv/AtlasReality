using Atlas.Service.Data;
using Atlas.Service.Domain;
using Atlas.Service.Features.Stars;
using Atlas.Service.Platform;
using Atlas.Service.Platform.Endpoints;
using Atlas.Service.Platform.Errors;
using Atlas.Service.Platform.Messaging;
using Atlas.Service.Platform.Pipeline;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Service.Features.Travel;

/// <summary>Scenario 4: a flight to a knowledge. The first entry writes one visit row (decision §52); the flight goes into the trail.</summary>
public static class FlyTo
{
    public sealed record Request(int To);

    public sealed record Command(int To) : ICommand<Result<Arrival>>;

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapPost("/api/trail/flights", async Task<Results<Ok<Arrival>, ProblemHttpResult>> (
                Request request, bool? dry, WriteMode mode, ISender sender, CancellationToken ct) =>
            {
                mode.Request(dry);
                var result = await sender.Send(new Command(request.To), ct);
                return result.IsOk ? TypedResults.Ok(result.Value) : result.Failure!.ToProblem();
            })
            .WithName(nameof(FlyTo))
            .ProducesProblems(StatusCodes.Status400BadRequest, StatusCodes.Status404NotFound);
    }

    internal sealed class Handler(KnowledgeReader reader, TrailStore store, AtlasDbContext db) : ICommandHandler<Command, Result<Arrival>>
    {
        public async Task<Result<Arrival>> Handle(Command command, CancellationToken ct)
        {
            // A merged knowledge is read as the one it was merged into: the trail keeps that one.
            if (await reader.ReadAsync(command.To, ct) is not { } knowledge)
                return new Failure(ProblemCode.NotFound, $"Знания {command.To} нет.");

            var trail = await store.LoadAsync(ct);
            int? from = trail.Count > 0 ? trail[^1] : null;
            var first = !await db.Visits.AnyAsync(v => v.KnowledgeId == knowledge.Id, ct);
            if (first)
            {
                var via = from is null
                    ? null
                    : await db.Links.Where(l => l.FromId == from && l.ToId == knowledge.Id && l.RetiredAt == null).Select(l => (int?)l.Id).FirstOrDefaultAsync(ct);
                db.Visits.Add(new Visit { KnowledgeId = knowledge.Id, FromKnowledgeId = from, ViaLinkId = via });
                await db.SaveChangesAsync(ct);
            }

            if (from != knowledge.Id)
                trail.Add(knowledge.Id);
            await store.SaveAsync(trail, ct);
            return new Arrival(TrailStore.View(trail), knowledge, first);
        }
    }
}
