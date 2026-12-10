using System.Net.NetworkInformation;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// The adapters of the PC and the router behind them (spec B002, clarification 6 and 17). The real one asks Windows; tests put their
/// own list in its place, so no test depends on the address the machine has today.
/// </summary>
public interface INetworkAdapters
{
    /// <summary>The IPv4 addresses of the adapters that are up, not loopback or tunnel, with a default gateway.</summary>
    IReadOnlyList<NetworkAdapter> List();

    /// <summary>
    /// Asks the network for the MAC address of the gateway of <paramref name="adapter"/>, every time anew: an entry the system
    /// remembers is not a confirmation. Null when the router does not answer (or the system has no way to ask).
    /// </summary>
    /// <param name="adapter">The adapter whose gateway is asked.</param>
    PhysicalAddress? ResolveGatewayMac(NetworkAdapter adapter);
}
