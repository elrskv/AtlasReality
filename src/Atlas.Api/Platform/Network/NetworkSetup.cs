using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Settings;
using Microsoft.AspNetCore.HostFiltering;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform.Network;

/// <summary>Registration of what concerns the network side of the service (spec B002).</summary>
internal static class NetworkSetup
{
    /// <summary>
    /// The nosniff header on every response, compression, and the plan of what the service listens on and whom it lets in, with the
    /// parts that follow it: the endpoints of Kestrel and the host filter.
    /// </summary>
    /// <param name="services">The service collection of the host.</param>
    /// <param name="serves">
    /// False in the <c>migrate</c> mode: building the host asks for the server, the server for its options, and the setup of the options
    /// for the plan; without it the plan, and with it the network settings, are never asked for.
    /// </param>
    public static IServiceCollection AddAtlasNetwork(this IServiceCollection services, bool serves = true)
    {
        // Index 0: the host adds its own startup filters (host filtering among them) before this code runs; the first filter in the list
        // is the outermost, so the header reaches the 400 of the host filter too.
        services.Insert(0, ServiceDescriptor.Transient<IStartupFilter, NosniffStartupFilter>());
        // The network settings: a wrong home address stops the service at launch, but only a service that serves checks it. The migrate
        // mode and the build of the OpenAPI description never ask for these options, so a wrong address cannot stop them (spec B002, T12).
        OptionsBuilder<NetworkOptions> network = services.AddOptions<NetworkOptions>().BindConfiguration(NetworkOptions.Section);
        if (serves && !BuildMode.IsDescriptionBuild)
        {
            network.ValidateOnStart();
        }

        services.AddSingleton<IValidateOptions<NetworkOptions>, NetworkOptionsValidator>();
        services.AddSingleton<INetworkAdapters, WindowsNetworkAdapters>();
        services.AddSingleton<IHomeRouterFile, HomeRouterFile>();
        services.AddSingleton<HomeCandidateFinder>();
        // A service from DI, not a static class like migrate: it can be given other adapters in a test (TD-13 does not grow).
        services.AddSingleton<IHomeNetworkCommand, HomeNetworkCommand>();
        services.AddSingleton<IListenPlanner, ListenPlanner>();
        // Lazily, at the first use: the build of the OpenAPI description and the migrate mode never ask for it, so they never read the
        // network. A wrong Urls stops the service at launch, when the server asks for its endpoints.
        services.AddSingleton(sp => sp.GetRequiredService<IListenPlanner>().Plan(sp.GetRequiredService<IConfiguration>()["Urls"]));
        if (serves)
        {
            services.AddSingleton<IConfigureOptions<KestrelServerOptions>, KestrelSetup>();
        }

        services.AddSingleton<IPostConfigureOptions<HostFilteringOptions>, HostFilterSetup>();
        // The texts of the service come from resources (ADR 0009); the language of a request is set by UseAtlasLocalization.
        services.AddLocalization();
        // One line in the log after the start; not under the build of the OpenAPI description.
        StartupReport.AddAtlasStartupReport(services);
        return services.AddAtlasCompression();
    }
}
