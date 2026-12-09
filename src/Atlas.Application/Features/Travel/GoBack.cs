using Atlas.Application.Features.Stars;
using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Travel;

/// <summary>A step back along the trail. Nothing behind - 409 <c>nothing-behind</c>. Writes nothing to the database.</summary>
public static class GoBack
{
    public sealed record Command : ICommand<Result<Arrival>>;

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapPost("/api/trail/back", async Task<Results<Ok<Arrival>, ProblemHttpResult>> (bool? dry, ISender sender, CancellationToken ct) =>
            {
                // dry is accepted like on every write address; the trail moves anyway (plan B001, "След").
                _ = dry;
                var result = await sender.Send(new Command(), ct);
                return result.IsOk ? TypedResults.Ok(result.Value) : result.Failure!.ToProblem();
            })
            .WithName(nameof(GoBack))
            .ProducesProblems(StatusCodes.Status409Conflict);
    }

    internal sealed class Handler(IKnowledgeReader reader, TrailStore store) : ICommandHandler<Command, Result<Arrival>>
    {
        public async Task<Result<Arrival>> Handle(Command command, CancellationToken ct)
        {
            var trail = await store.LoadAsync(ct);
            if (trail.Count < 2)
                return new Failure(ProblemCode.NothingBehind, "Позади ничего нет.");

            trail.RemoveAt(trail.Count - 1);
            await store.SaveAsync(trail, ct);
            // The star behind always exists: knowledge is never deleted, only merged, and the reader follows the merge.
            var knowledge = await reader.ReadAsync(trail[^1], ct)
                ?? throw new InvalidOperationException($"Knowledge {trail[^1]} from the trail is gone.");
            return new Arrival(TrailStore.View(trail), knowledge, false);
        }
    }
}
