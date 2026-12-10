using System.Net;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// Chooses the addresses that may be the home address: the IPv4 addresses of private ranges on the adapters (spec B002, clarification
/// 6). It only finds; whether exactly one is needed (<c>auto</c>, the command) or a given one is looked for (an address in the setting)
/// is the caller's rule.
/// </summary>
public sealed class HomeCandidateFinder(INetworkAdapters adapters)
{
    /// <summary>All addresses of private ranges on the adapters of the PC that have a default gateway.</summary>
    public IReadOnlyList<NetworkAdapter> All()
        =>
        [.. adapters.List().Where(a => PrivateAddress.IsPrivate(a.Address)).DistinctBy(a => (a.InterfaceIndex, a.Address))];

    /// <summary>The adapter the given address is on, among all candidates; null when the PC has no such address.</summary>
    /// <param name="address">The address from the setting.</param>
    public NetworkAdapter? Find(IPAddress address) => All().FirstOrDefault(a => a.Address.Equals(address));
}
