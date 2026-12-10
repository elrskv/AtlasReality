using System.Net;
using System.Net.Sockets;
using Atlas.Infrastructure.Network;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service under test on a real Kestrel (not the in-memory test server): for the checks of what it listens on. The port is a free
/// one of the PC, taken for this factory only; the product ports 5090-5093 are never used.
/// </summary>
public sealed class KestrelFactory : AtlasFactory
{
    private readonly Dictionary<string, string?> _settings = [];

    public KestrelFactory(params (string Key, string Value)[] settings)
    {
        Port = FreePort();
        _settings["Urls"] = $"http://127.0.0.1:{Port}";
        foreach ((string key, string value) in settings)
        {
            _settings[key] = value;
        }

        UseKestrel();
    }

    /// <summary>The port the service is told to listen on.</summary>
    public int Port { get; }

    /// <summary>
    /// A ready plan given straight to the endpoints of Kestrel, in place of the planner (spec B002, clarification 17): the checks of the
    /// private ranges are the planner's own tests, and the product code has no way round them. Takes the port of the service.
    /// </summary>
    public Func<int, ListenPlan>? PlanFor { get; init; }

    /// <summary>
    /// The state of the home network the service under test reads, put in place of its own: the test holds the instance and moves it
    /// from outside, whichever host the factory serves from. Not set: the service keeps its own.
    /// </summary>
    public IHomeNetworkState? HomeState { get; init; }

    protected override IReadOnlyDictionary<string, string?> Extra => _settings;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            if (PlanFor is { } planFor)
            {
                services.RemoveAll<IListenPlanner>();
                services.AddSingleton<IListenPlanner>(new FixedPlanner(planFor(Port)));
            }

            if (HomeState is { } state)
            {
                services.RemoveAll<IHomeNetworkState>();
                services.AddSingleton<IHomeNetworkState>(state);
            }
        });
    }

    /// <summary>A free port of the loopback address, taken for one test only.</summary>
    internal static int FreePort()
    {
        using var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        return ((IPEndPoint)probe.LocalEndpoint).Port;
    }

    private sealed class FixedPlanner(ListenPlan plan) : IListenPlanner
    {
        public ListenPlan Plan(string? urls) => plan;
    }
}
