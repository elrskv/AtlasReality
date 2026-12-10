using Atlas.Infrastructure.Network;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service under test with a home address (spec B002, plan 1.1, "Data"): the only factory that may open one. The adapters of the PC
/// and the file of the router are its own stand-ins (<see cref="Adapters"/>, <see cref="RouterFile"/>: the home network 192.168.50.x of
/// <see cref="TestNetwork"/>), so no test reads the real adapters, asks the real router or touches the real <c>data\network</c>.
/// The in-memory server has no socket: a test names the address a request came to in the <see cref="LocalAddressStartupFilter.Header"/>
/// header. <see cref="Kestrel"/> puts the real server in place of it, and then the factory refuses any plan that listens on a home
/// address: only a home address the PC does not have may be started on a real socket.
/// </summary>
public class HomeFactory : AtlasFactory
{
    private readonly CapturingLogProvider _log = new();

    private readonly bool _kestrel;

    /// <summary>The adapters of the made-up PC: one, on the home network; a test may change the list while the service runs.</summary>
    public StubNetworkAdapters Adapters { get; } = new StubNetworkAdapters(TestNetwork.Home());

    /// <summary>The file of the router in memory; it holds the router the adapters answer with.</summary>
    public StubHomeRouterFile RouterFile { get; } = new StubHomeRouterFile(TestNetwork.Router);

    /// <summary>The value of <c>Atlas:Network:HomeAddress</c>.</summary>
    public string HomeAddress { get; init; } = "192.168.50.10";

    /// <summary>Whether <see cref="Port"/> is a real one: the service then listens on a real Kestrel at it.</summary>
    public bool Kestrel
    {
        get => _kestrel;
        init
        {
            _kestrel = value;
            if (value)
            {
                Port = KestrelFactory.FreePort();
                UseKestrel();
            }
        }
    }

    /// <summary>The port of a real server; 0 when the server is the in-memory one.</summary>
    public int Port { get; private set; }

    /// <summary>The messages the service wrote so far, by any category.</summary>
    public IReadOnlyList<string> Lines => _log.Snapshot();

    protected override bool OpensHomeAddress => true;

    protected override IReadOnlyDictionary<string, string?> Extra
    {
        get
        {
            var settings = new Dictionary<string, string?>
            {
                ["Atlas:Network:HomeAddress"] = HomeAddress,
                // The factory keeps the log at Warning; the report of the start is Information.
                ["Logging:LogLevel:Atlas.Api.Platform.Network.StartupReport"] = "Information",
            };
            if (Kestrel)
            {
                settings["Urls"] = $"http://127.0.0.1:{Port}";
            }

            return settings;
        }
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureLogging(logging => logging.AddProvider(_log));
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<INetworkAdapters>();
            services.AddSingleton<INetworkAdapters>(Adapters);
            services.RemoveAll<IHomeRouterFile>();
            services.AddSingleton<IHomeRouterFile>(RouterFile);
            if (Kestrel)
            {
                Decorate(services);
            }

            // The watch would confirm the made-up network on its own thread in real time and undo what a test of the guard has set; the
            // watch is tested on its own (HomeNetworkWatchTests), and its registration in HomeNetworkWiringTests.
            foreach (ServiceDescriptor watch in services.Where(d => d.ImplementationType == typeof(HomeNetworkWatch)).ToList())
            {
                services.Remove(watch);
            }
        });
    }

    // A real socket is opened only where the plan has no home address.
    private static void Decorate(IServiceCollection services)
    {
        ServiceDescriptor planner = services.Single(d => d.ServiceType == typeof(IListenPlanner));
        services.Remove(planner);
        services.AddSingleton<IListenPlanner>(sp => new SocketSafePlanner(
            (IListenPlanner)ActivatorUtilities.CreateInstance(sp, planner.ImplementationType!)));
    }

    private sealed class SocketSafePlanner(IListenPlanner inner) : IListenPlanner
    {
        public ListenPlan Plan(string? urls)
        {
            ListenPlan plan = inner.Plan(urls);
            return plan.Home is null
                ? plan
                : throw new InvalidOperationException("Tests must not listen on a home address with a real socket.");
        }
    }
}
