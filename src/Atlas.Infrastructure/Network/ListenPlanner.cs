using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;

namespace Atlas.Infrastructure.Network;

/// <summary>The planner (see <see cref="IListenPlanner"/>): the loopback part.</summary>
public sealed partial class ListenPlanner : IListenPlanner
{
    /// <inheritdoc />
    public ListenPlan Plan(string? urls)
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

        return new ListenPlan(
            port,
            [IPAddress.Loopback],
            ["localhost", "127.0.0.1"],
            // A browser leaves the default port out of the Origin it sends.
            [$"http://localhost{PortPart(port)}", $"http://127.0.0.1{PortPart(port)}"],
            []);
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
