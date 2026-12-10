using System.Net;
using System.Net.Sockets;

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

    protected override IReadOnlyDictionary<string, string?> Extra => _settings;

    private static int FreePort()
    {
        using var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        return ((IPEndPoint)probe.LocalEndpoint).Port;
    }
}
