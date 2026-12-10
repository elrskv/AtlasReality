namespace Atlas.Api.Platform.Network;

/// <summary>Registration of what concerns the network side of the service (spec B002).</summary>
internal static class NetworkSetup
{
    /// <summary>The nosniff header on every response, and compression.</summary>
    /// <param name="services">The service collection of the host.</param>
    public static IServiceCollection AddAtlasNetwork(this IServiceCollection services)
    {
        // Index 0: the host adds its own startup filters (host filtering among them) before this code runs; the first filter in the list
        // is the outermost, so the header reaches the 400 of the host filter too.
        services.Insert(0, ServiceDescriptor.Transient<IStartupFilter, NosniffStartupFilter>());
        return services.AddAtlasCompression();
    }
}
