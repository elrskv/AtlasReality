using System.Net.NetworkInformation;
using Atlas.Infrastructure.Network;

namespace Atlas.Tests.Infrastructure;

/// <summary>The adapters of a PC that the test describes: the list and what each gateway answers. Counts the calls.</summary>
public sealed class StubNetworkAdapters : INetworkAdapters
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
