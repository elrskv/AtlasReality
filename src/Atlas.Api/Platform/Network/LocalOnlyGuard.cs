using System.Net;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// The description of the API and its page (<c>/openapi...</c>, <c>/swagger...</c>) are for the PC itself: a request is answered only
/// when the connection was accepted on <c>127.0.0.1</c> (spec B002, clarification 9, criterion 8). Any other local address, or none, gets
/// 404 as if the path did not exist; the status-code pages give it the body of B001. The step stands right after <see cref="OriginGuard"/>,
/// so a writing request with a foreign <c>Origin</c> is still refused with 403 first.
/// </summary>
internal sealed class LocalOnlyGuard(RequestDelegate next)
{
    private static readonly string[] Prefixes = ["/openapi", "/swagger"];

    /// <summary>Answers 404 to a closed path on a connection that is not on the loopback address, passes everything else on.</summary>
    /// <param name="context">The request.</param>
    public Task InvokeAsync(HttpContext context)
    {
        if (!IsClosed(context.Request.Path) || IPAddress.Loopback.Equals(context.Connection.LocalIpAddress))
        {
            return next(context);
        }

        // No body here: the status-code pages, which stand earlier in the pipeline, write it.
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return Task.CompletedTask;
    }

    private static bool IsClosed(PathString path)
        => Prefixes.Any(prefix => path.Value?.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) == true);
}
