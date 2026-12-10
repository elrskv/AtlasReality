using System.Globalization;
using System.Net;
using System.Net.NetworkInformation;
using System.Text.RegularExpressions;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// The planner (see <see cref="IListenPlanner"/>). The port comes from <c>Urls</c>. The home address is added only when the PC really
/// has it and the router behind its adapter is the one remembered by <c>home-network remember</c> (spec B002, clarification 6); in
/// every other case the service listens on <c>127.0.0.1</c> alone and the plan says why in its warnings.
/// </summary>
public sealed partial class ListenPlanner(IOptions<NetworkOptions> options, INetworkAdapters adapters, IHomeRouterFile routerFile)
    : IListenPlanner
{
    private const string HomeAddressSetting = NetworkOptions.Section + ":HomeAddress";

    private readonly HomeCandidateFinder _finder = new HomeCandidateFinder(adapters);

    /// <inheritdoc />
    public ListenPlan Plan(string? urls)
    {
        int port = ReadPort(urls);
        string home = options.Value.HomeAddress.Trim();
        // Without a home address nothing is asked of the PC: no adapters, no file of the router.
        if (home.Length == 0)
        {
            return Build(port, null, []);
        }

        // Spec 1.1.2: whenever a home address is set the folder of the router must lie inside data\, whatever the PC and the router
        // say after; a folder outside stops the start (the exception names Atlas:Network:Path), as reading the file would have.
        routerFile.CheckFolder();
        if (home == NetworkOptions.Auto)
        {
            return PlanAuto(port);
        }

        if (!PrivateAddress.TryParse(home, out IPAddress address))
        {
            throw new InvalidOperationException(
                $"{HomeAddressSetting} is '{home}': it must be empty, '{NetworkOptions.Auto}' or a private IPv4 address.");
        }

        NetworkAdapter? adapter = _finder.Find(address);
        return adapter is null
            ? Unused(port, $"{HomeAddressSetting} is {address}, but no adapter of this PC has that address (with a gateway)")
            : Confirm(port, adapter);
    }

    private ListenPlan PlanAuto(int port)
    {
        IReadOnlyList<NetworkAdapter> found = _finder.All();
        if (found.Count == 1)
        {
            return Confirm(port, found[0]);
        }

        string list = found.Count == 0 ? "none" : string.Join(", ", found.Select(c => c.Address.ToString()));
        return Unused(
            port,
            $"{HomeAddressSetting} is '{NetworkOptions.Auto}', which needs exactly one private address with a gateway; the PC has " +
                $"{found.Count} (found: {list}). Write the address in the setting");
    }

    // The address is there; the network behind it must be the remembered one.
    private ListenPlan Confirm(int port, NetworkAdapter adapter)
    {
        PhysicalAddress? remembered = routerFile.Read();
        if (remembered is null)
        {
            return Unused(
                port, $"The home address {adapter.Address} is not used: the router is not remembered. Run `home-network remember`");
        }

        PhysicalAddress? found = adapters.ResolveGatewayMac(adapter);
        if (found is not null && RouterMac.IsUsable(found) && found.Equals(remembered))
        {
            return Build(port, new HomeNetwork(adapter.Address, found), []);
        }

        string seen = found is null ? "the router did not answer" : $"the router found has the MAC {RouterMac.Format(found)}";
        return Unused(
            port,
            $"The home address {adapter.Address} is not used: {seen}, which is not the remembered one (this may be another network). " +
                "After a change of router run `home-network remember` again");
    }

    private static ListenPlan Unused(int port, string reason) => Build(port, null, [$"{reason}; listening on 127.0.0.1 only."]);

    private static ListenPlan Build(int port, HomeNetwork? home, IReadOnlyList<string> warnings)
    {
        List<IPAddress> addresses = [IPAddress.Loopback];
        List<string> hosts = ["localhost", "127.0.0.1"];
        // A browser leaves the default port out of the Origin it sends.
        List<string> origins = [$"http://localhost{PortPart(port)}", $"http://127.0.0.1{PortPart(port)}"];
        if (home is not null)
        {
            addresses.Add(home.Address);
            hosts.Add(home.Address.ToString());
            origins.Add($"http://{home.Address}{PortPart(port)}");
        }

        return new ListenPlan(port, addresses, hosts, origins, warnings, home);
    }

    private static int ReadPort(string? urls)
    {
        string[] addresses = (urls ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (addresses.Length != 1)
        {
            throw Wrong(urls);
        }

        Match match = LoopbackUrl().Match(addresses[0]);
        if (!match.Success || !int.TryParse(match.Groups["port"].ValueSpan, CultureInfo.InvariantCulture, out int port)
            || port is < 1 or > 65535)
        {
            throw Wrong(urls);
        }

        return port;
    }

    private static string PortPart(int port) => port == 80 ? "" : $":{port}";

    private static InvalidOperationException Wrong(string? urls)
    {
        return new InvalidOperationException(
            $"The setting Urls must be exactly one address, http://127.0.0.1:<port> (spec B002); it is '{urls}'.");
    }

    [GeneratedRegex(@"^http://127\.0\.0\.1:(?<port>[0-9]{1,5})/?$", RegexOptions.IgnoreCase)]
    private static partial Regex LoopbackUrl();
}
