using System.Net.NetworkInformation;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// The command: it picks the adapter by the rule of <c>auto</c> (exactly one private address with a gateway; the spec does not let it
/// guess between Wi-Fi, Ethernet and a VPN), asks the router for the MAC anew and writes it. It reads no database and no settings but
/// the network ones, so the host of the command is built without them.
/// </summary>
public sealed class HomeNetworkCommand(HomeCandidateFinder finder, INetworkAdapters adapters, IHomeRouterFile routerFile)
    : IHomeNetworkCommand
{
    /// <inheritdoc />
    public int Run(TextWriter output)
    {
        IReadOnlyList<NetworkAdapter> found = finder.All();
        if (found.Count != 1)
        {
            return Refuse(output, found);
        }

        NetworkAdapter adapter = found[0];
        PhysicalAddress? mac = adapters.ResolveGatewayMac(adapter);
        if (mac is null)
        {
            output.WriteLine($"Refused: the router behind {adapter.Name} ({adapter.Address}) did not answer. Nothing was remembered.");
            return 1;
        }

        try
        {
            routerFile.Write(mac);
        }
        catch (InvalidOperationException e)
        {
            output.WriteLine($"Refused: {e.Message}");
            return 1;
        }

        output.WriteLine(
            $"Remembered the router of the home network: adapter {adapter.Name}, address {adapter.Address}, MAC {RouterMac.Format(mac)}.");
        return 0;
    }

    private static int Refuse(TextWriter output, IReadOnlyList<NetworkAdapter> found)
    {
        if (found.Count == 0)
        {
            output.WriteLine("Refused: no adapter has a private IPv4 address and a default gateway. Nothing was remembered.");
            return 1;
        }

        output.WriteLine($"Refused: {found.Count} adapters have a private IPv4 address and a gateway, and exactly one is needed:");
        foreach (NetworkAdapter adapter in found)
        {
            output.WriteLine($"  {adapter.Name}: {adapter.Address}");
        }

        output.WriteLine("Nothing was remembered. The spec asks for exactly one: tell the author, a new version of the spec decides.");
        return 1;
    }
}
