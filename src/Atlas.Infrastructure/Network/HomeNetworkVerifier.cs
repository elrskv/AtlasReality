namespace Atlas.Infrastructure.Network;

/// <summary>
/// The condition on which the home network stays open and on which access returns (plan B002 1.1, amendment 6): the home address is
/// still on an adapter of the PC, the gateway of that adapter answers a fresh question, and its MAC is the one the plan confirmed.
/// </summary>
public sealed class HomeNetworkVerifier(INetworkAdapters adapters)
{
    /// <summary>Asks the PC and the router anew. May hold the thread for seconds when the router is silent: call it apart.</summary>
    /// <param name="home">The home network the service listens in.</param>
    public bool IsStillHome(HomeNetwork home)
    {
        NetworkAdapter? adapter = new HomeCandidateFinder(adapters).Find(home.Address);
        return adapter is not null
            && adapters.ResolveGatewayMac(adapter) is { } mac && RouterMac.IsUsable(mac) && mac.Equals(home.RouterMac);
    }
}
