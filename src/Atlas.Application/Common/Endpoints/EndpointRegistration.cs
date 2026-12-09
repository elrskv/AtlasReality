using System.Reflection;

namespace Atlas.Application.Common.Endpoints;

public static class EndpointRegistration
{
    private static readonly MethodInfo MapOne =
        typeof(EndpointRegistration).GetMethod(nameof(Map), BindingFlags.NonPublic | BindingFlags.Static)!;

    /// <summary>Finds every <see cref="IEndpoint"/> in the service assembly and maps it: a new use case touches no shared file.</summary>
    public static IEndpointRouteBuilder MapEndpoints(this IEndpointRouteBuilder app)
    {
        var endpoints = typeof(EndpointRegistration).Assembly.GetTypes()
            .Where(t => t is { IsAbstract: false, IsInterface: false } && t.IsAssignableTo(typeof(IEndpoint)))
            .OrderBy(t => t.FullName, StringComparer.Ordinal);
        // The OpenAPI tag of a method group is the name of its declaring type ("Endpoint" in every folder); this group keeps
        // the tag a lambda gets by default, the name of the application, so v1.json does not change (ADR 0008).
        // Caveat: an endpoint that calls its own .WithTags gets two tags, its own and this one.
        var group = app.MapGroup("").WithTags(app.ServiceProvider.GetRequiredService<IHostEnvironment>().ApplicationName);
        foreach (var type in endpoints)
            MapOne.MakeGenericMethod(type).Invoke(null, [group]);
        return app;
    }

    private static void Map<T>(IEndpointRouteBuilder app) where T : IEndpoint => T.Map(app);
}
