using System.Net;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// What the service listens on and whom it lets in: the one source for the Kestrel endpoints, the host filter and the origin guard
/// (spec B002, clarification 17). Built once at the first use, never changes while the service runs.
/// </summary>
/// <param name="Port">The port of every endpoint; the one from <c>Urls</c>.</param>
/// <param name="Addresses">The addresses to listen on, all at <paramref name="Port"/>.</param>
/// <param name="Hosts">The host names a request may name in its <c>Host</c> header (without a port: any port).</param>
/// <param name="Origins">
/// The origins that count as the service's own (scheme, host and port, in lower case); a request that changes data and names another
/// origin is refused.
/// </param>
/// <param name="Warnings">What the planner found and did not use; goes to the startup report.</param>
/// <param name="Home">The home network, when the service listens in it; null when it listens on <c>127.0.0.1</c> only.</param>
public sealed record ListenPlan(
    int Port,
    IReadOnlyList<IPAddress> Addresses,
    IReadOnlyList<string> Hosts,
    IReadOnlyList<string> Origins,
    IReadOnlyList<string> Warnings,
    HomeNetwork? Home = null);
