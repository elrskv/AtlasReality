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
    /// <param name="configuration">Where <c>Atlas:Network:HomeAddress</c> is read from; the watch is added only when it is set.</param>
    /// <param name="serves">
    /// False in a command mode (<c>migrate</c>, <c>home-network remember</c>): building the host asks for the server, the server for its
    /// options, and the setup of the options for the plan; without it the plan is never asked for and the network settings are not
    /// validated at launch. A command that reads them (<c>home-network remember</c>, through the file of the router) gets the
    /// validation error of a wrong value as a refusal with the message.
    /// </param>
    public static IServiceCollection AddAtlasNetwork(this IServiceCollection services, IConfiguration configuration, bool serves = true)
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
        AddHomeNetworkWatch(services, configuration, serves);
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

    // The state is read by the guard on every request; the watch keeps it true. Without a home address (and in the migrate mode and the
    // build of the OpenAPI description) there is no watch at all; with an address that the planner then does not use, the watch is there
    // and ends at once, because the plan has no home network (spec B002, plan 1.1, amendment 7).
    private static void AddHomeNetworkWatch(IServiceCollection services, IConfiguration configuration, bool serves)
    {
        services.AddSingleton<INetworkChanges, SystemNetworkChanges>();
        services.AddSingleton<HomeNetworkVerifier>();
        services.AddSingleton<IHomeNetworkState>(sp => new HomeNetworkState(
            sp.GetRequiredService<TimeProvider>(), confirmedAtStart: sp.GetRequiredService<ListenPlan>().Home is not null));
        bool homeAddressSet = !string.IsNullOrWhiteSpace(configuration[$"{NetworkOptions.Section}:HomeAddress"]);
        if (serves && homeAddressSet && !BuildMode.IsDescriptionBuild)
        {
            services.AddHostedService<HomeNetworkWatch>();
        }
    }
}
