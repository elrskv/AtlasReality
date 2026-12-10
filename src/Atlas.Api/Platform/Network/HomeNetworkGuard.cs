using Atlas.Infrastructure.Network;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// The first step of the application (spec B002, plan 1.1, "Checking the network while the service runs"): a request that came in on
/// the home address while the home network is not confirmed is cut off, as if the connection were never made. The step looks at every
/// request, so a connection kept open from before is closed on its next request too. The loopback address is never touched.
/// It stands before the localization, the guards and everything else: nothing of the service answers a network it cannot recognise.
/// </summary>
internal sealed class HomeNetworkGuard(RequestDelegate next)
{
    /// <summary>Cuts the request off or passes it on.</summary>
    /// <param name="context">The request.</param>
    /// <param name="plan">The plan; its home network, if any, is the address to watch.</param>
    /// <param name="state">Whether the home network is confirmed now.</param>
    public Task InvokeAsync(HttpContext context, ListenPlan plan, IHomeNetworkState state)
    {
        if (plan.Home is { } home && home.Address.Equals(context.Connection.LocalIpAddress) && !state.IsConfirmed)
        {
            context.Abort();
            return Task.CompletedTask;
        }

        return next(context);
    }
}
