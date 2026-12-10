using System.Net.NetworkInformation;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// The command: it first checks that the folder of the router lies inside <c>data</c> (spec B002 1.1.2), then picks the adapter by the
/// rule of <c>auto</c> (exactly one private address with a gateway; the spec does not let it guess between Wi-Fi, Ethernet and a VPN),
/// asks the router for the MAC anew and writes it. It reads no database and no settings but the network ones, so the host of the
/// command is built without them.
/// </summary>
public sealed class HomeNetworkCommand(HomeCandidateFinder finder, INetworkAdapters adapters, IHomeRouterFile routerFile)
    : IHomeNetworkCommand
{
    /// <inheritdoc />
    public int Run(TextWriter output)
    {
        // The folder first: a folder outside data is refused whatever the PC and the router are (the message names the setting). The
        // options of the file may be refused too (a wrong value of a network setting); that is a refusal with the message, not a crash.
        try
        {
            routerFile.CheckFolder();
        }
        catch (Exception e) when (e is InvalidOperationException or OptionsValidationException)
        {
            return Refuse(output, e.Message);
        }

        IReadOnlyList<NetworkAdapter> found = finder.All();
        if (found.Count != 1)
        {
            return Refuse(output, found);
        }

        NetworkAdapter adapter = found[0];
        PhysicalAddress? mac = adapters.ResolveGatewayMac(adapter);
        if (mac is null || !RouterMac.IsUsable(mac))
        {
            output.WriteLine($"Refused: the router behind {adapter.Name} ({adapter.Address}) did not answer. Nothing was remembered.");
            return 1;
        }

        try
        {
            routerFile.Write(mac);
        }
        catch (Exception e) when (e is InvalidOperationException or OptionsValidationException)
        {
            return Refuse(output, e.Message);
        }

        output.WriteLine(
            $"Remembered the router of the home network: adapter {adapter.Name}, address {adapter.Address}, MAC {RouterMac.Format(mac)}.");
        return 0;
    }

    private static int Refuse(TextWriter output, string message)
    {
        output.WriteLine($"Refused: {message} Nothing was remembered.");
        return 1;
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
