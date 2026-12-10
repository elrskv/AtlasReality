using Microsoft.Net.Http.Headers;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// Adds <c>X-Content-Type-Options: nosniff</c> to every response. It is the first startup filter (see <see cref="NetworkSetup"/>), so it
/// stands before the host filtering of the framework and covers its 400 too. The header is set when the response starts, because the
/// exception handler clears the headers it finds.
/// </summary>
internal sealed class NosniffStartupFilter : IStartupFilter
{
    /// <summary>Puts the step in front of everything the host builds.</summary>
    /// <param name="next">The rest of the pipeline.</param>
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app => Wire(app, next);

    private static void Wire(IApplicationBuilder app, Action<IApplicationBuilder> next)
    {
        app.Use(SetOnStart);
        next(app);
    }

    private static Task SetOnStart(HttpContext context, RequestDelegate rest)
    {
        context.Response.OnStarting(SetHeader, context.Response);
        return rest(context);
    }

    private static Task SetHeader(object state)
    {
        ((HttpResponse)state).Headers[HeaderNames.XContentTypeOptions] = "nosniff";
        return Task.CompletedTask;
    }
}
