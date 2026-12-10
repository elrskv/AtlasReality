using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The test server has no socket, so a request has no local address; the service decides by it (the description is for 127.0.0.1 only).
/// This filter sets 127.0.0.1, or the address a test names in <see cref="Header"/>; on a real socket it leaves the address the socket
/// has. It lives in the tests: the service reads the connection, never a header.
/// </summary>
internal sealed class LocalAddressStartupFilter : IStartupFilter
{
    /// <summary>The header a test sets to be received on another address; <c>none</c> leaves the address empty.</summary>
    public const string Header = "X-Test-Local-Ip";

    /// <summary>Puts the step in front of the pipeline of the service.</summary>
    /// <param name="next">The rest of the pipeline.</param>
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app => Wire(app, next);

    private static void Wire(IApplicationBuilder app, Action<IApplicationBuilder> next)
    {
        app.Use(SetAddress);
        next(app);
    }

    private static Task SetAddress(HttpContext context, RequestDelegate rest)
    {
        string? named = context.Request.Headers[Header];
        // A real socket (the Kestrel factories) knows its own address; only a connection without one is given 127.0.0.1.
        context.Connection.LocalIpAddress = named switch
        {
            null or "" => context.Connection.LocalIpAddress ?? IPAddress.Loopback,
            "none" => null,
            _ => IPAddress.Parse(named),
        };
        return rest(context);
    }
}
