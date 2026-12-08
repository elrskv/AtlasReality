using System.Reflection;

namespace Atlas.Service.Platform;

/// <summary>An address of the API. Each use case maps its own address; Program.cs maps them all with one line.</summary>
public interface IEndpoint
{
    static abstract void Map(IEndpointRouteBuilder app);
}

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
        foreach (var type in endpoints)
            MapOne.MakeGenericMethod(type).Invoke(null, [app]);
        return app;
    }

    private static void Map<T>(IEndpointRouteBuilder app) where T : IEndpoint => T.Map(app);
}
