using System.Net;
using Atlas.Infrastructure.Network;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// The first step of the application's own pipeline (spec B002, plan 1.1, "Checking the network while the service runs"): while the
/// home network is not confirmed, a request that did not come in on the loopback address is cut off, as if the connection were never
/// made. Fail closed: a request whose local address is unknown (null) is not loopback, and the home address itself is cut off even where
/// the system counts it as loopback (a test puts the home address in 127.0.0.0/8). The step looks at every request, so a connection
/// kept open from before is closed on its next request too. Before it stand only the steps of the host: the nosniff header and the host
/// filter, whose 400 (a foreign <c>Host</c>) is answered first. Everything of the service — the localization, the guards of the origin
/// and of the description, the sky and the API — stands behind it.
/// </summary>
internal sealed class HomeNetworkGuard(RequestDelegate next)
{
    /// <summary>Cuts the request off or passes it on.</summary>
    /// <param name="context">The request.</param>
    /// <param name="plan">The plan; without a home network there is nothing to guard and the service listens on loopback alone.</param>
    /// <param name="state">Whether the home network is confirmed now.</param>
    public Task InvokeAsync(HttpContext context, ListenPlan plan, IHomeNetworkState state)
    {
        if (plan.Home is { } home && !state.IsConfirmed && !IsLoopbackOnly(context.Connection.LocalIpAddress, home))
        {
            context.Abort();
            return Task.CompletedTask;
        }

        return next(context);
    }

    // Only a known loopback address that is not the home address passes while the network is not confirmed.
    private static bool IsLoopbackOnly(IPAddress? local, HomeNetwork home)
    {
        if (local is null)
        {
            return false;
        }

        // A socket of the dual-stack kind reports an IPv4 address in its mapped form (::ffff:a.b.c.d).
        IPAddress address = local.IsIPv4MappedToIPv6 ? local.MapToIPv4() : local;
        return IPAddress.IsLoopback(address) && !address.Equals(home.Address);
    }
}
