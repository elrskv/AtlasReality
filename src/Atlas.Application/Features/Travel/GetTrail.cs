using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Messaging;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Features.Travel;

/// <summary>Where the traveller stands now.</summary>
public static class GetTrail
{
    public sealed record Query : IQuery<TrailView>;

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapGet("/api/trail", async Task<Ok<TrailView>> (ISender sender, CancellationToken ct) => TypedResults.Ok(await sender.Send(new Query(), ct)))
            .WithName(nameof(GetTrail));
    }

    internal sealed class Handler(TrailStore store) : IQueryHandler<Query, TrailView>
    {
        public async Task<TrailView> Handle(Query query, CancellationToken ct) => TrailStore.View(await store.LoadAsync(ct));
    }
}
