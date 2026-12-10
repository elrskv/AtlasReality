using System.Net;
using System.Net.NetworkInformation;
using Atlas.Infrastructure.Network;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The made-up home network of the tests: 192.168.50.x and locally administered MACs, never the real ones (backend standard, section 10).
/// </summary>
public static class TestNetwork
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
