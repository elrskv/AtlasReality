using System.Reflection;

namespace Atlas.Api.Platform.Endpoints;

/// <summary>
/// Finds and maps every <see cref="IEndpoint"/>. Convention for all endpoints (ADR 0002, ADR 0008): an address lives in
/// <c>Endpoint.cs</c> of the scenario folder in Atlas.Api that mirrors the scenario of Application, and the
/// <c>sender.Send(...)</c> call inside it is MediatR 12.5.0 (<c>ISender</c>):
/// it runs the request through the pipeline (logging, validation, dry run) into the handler. See <c>ICommand&lt;T&gt;</c>.
/// </summary>
internal static class EndpointRegistration
{
    // The generic Map<T> below, found by reflection: IEndpoint.Map is a static abstract member and can be called only through a type
    // argument.
    private static readonly MethodInfo MapOne =
        typeof(EndpointRegistration).GetMethod(nameof(Map), BindingFlags.NonPublic | BindingFlags.Static)!;

    /// <summary>Finds every <see cref="IEndpoint"/> in the service assembly and maps it: a new use case touches no shared file.</summary>
    public static IEndpointRouteBuilder MapEndpoints(this IEndpointRouteBuilder app)
    {
        IOrderedEnumerable<Type> endpoints = typeof(EndpointRegistration).Assembly.GetTypes()
            .Where(t => t is { IsAbstract: false, IsInterface: false } && t.IsAssignableTo(typeof(IEndpoint)))
            // A fixed order keeps the generated openapi/v1.json stable between builds.
            .OrderBy(t => t.FullName, StringComparer.Ordinal);
        // The OpenAPI tag of a method group is the name of its declaring type ("Endpoint" in every folder); this group keeps
        // the tag a lambda gets by default, the name of the application, so v1.json does not change (ADR 0008).
        // Caveat: an endpoint that calls its own .WithTags gets two tags, its own and this one.
        RouteGroupBuilder group = app.MapGroup("").WithTags(app.ServiceProvider.GetRequiredService<IHostEnvironment>().ApplicationName);
        foreach (Type type in endpoints)
        {
            MapOne.MakeGenericMethod(type).Invoke(null, [group]);
        }

        return app;
    }

    private static void Map<T>(IEndpointRouteBuilder app) where T : IEndpoint => T.Map(app);
}
