using System.Net;
using System.Net.NetworkInformation;
using Atlas.Infrastructure.Network;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The made-up home network of the tests: 192.168.50.x and locally administered MACs, never the real ones (backend standard, section 10).
/// </summary>
internal static class TestNetwork
{
    public static readonly IPAddress HomeAddress = IPAddress.Parse("192.168.50.10");

    public static readonly IPAddress Gateway = IPAddress.Parse("192.168.50.1");

    /// <summary>The router the tests remember.</summary>
    public static readonly PhysicalAddress Router = PhysicalAddress.Parse("02-00-00-00-00-01");

    /// <summary>Another router, in the same subnet.</summary>
    public static readonly PhysicalAddress OtherRouter = PhysicalAddress.Parse("02-00-00-00-00-02");

    public static NetworkAdapter Home(string name = "Ethernet", int index = 7)
        => new NetworkAdapter(name, index, HomeAddress, Gateway);

    public static NetworkAdapter Adapter(string name, int index, string address, string gateway)
        => new NetworkAdapter(name, index, IPAddress.Parse(address), IPAddress.Parse(gateway));
}

/// <summary>The adapters of a PC that the test describes: the list and what each gateway answers. Counts the calls.</summary>
internal sealed class StubNetworkAdapters : INetworkAdapters
{
    private int _lists;
    private int _resolves;

    public StubNetworkAdapters(params NetworkAdapter[] adapters)
    {
        Adapters = adapters;
        Answer = _ => TestNetwork.Router;
    }

    /// <summary>The adapters the PC has now; a test may replace the list while the service runs.</summary>
    public IReadOnlyList<NetworkAdapter> Adapters { get; set; }

    /// <summary>What the gateway of an adapter answers; null is a silent router. May block, to stand for a hung question.</summary>
    public Func<NetworkAdapter, PhysicalAddress?> Answer { get; set; }

    public int ListCalls => Volatile.Read(ref _lists);

    public int ResolveCalls => Volatile.Read(ref _resolves);

    public IReadOnlyList<NetworkAdapter> List()
    {
        Interlocked.Increment(ref _lists);
        return Adapters;
    }

    public PhysicalAddress? ResolveGatewayMac(NetworkAdapter adapter)
    {
        Interlocked.Increment(ref _resolves);
        return Answer(adapter);
    }
}

/// <summary>The file of the router, in memory: no folder, nothing on disk.</summary>
internal sealed class StubHomeRouterFile(PhysicalAddress? remembered = null) : IHomeRouterFile
{
    public PhysicalAddress? Remembered { get; set; } = remembered;

    public int Writes { get; private set; }

    public int Reads { get; private set; }

    public PhysicalAddress? Read()
    {
        Reads++;
        return Remembered;
    }

    public void Write(PhysicalAddress mac)
    {
        Remembered = mac;
        Writes++;
    }
}
