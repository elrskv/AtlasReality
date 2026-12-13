using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service with a home address (<see cref="HomeFactory"/>) and one writing address that only the tests know, under the prefix the
/// local-only step closes: <c>POST</c> to <see cref="Path"/> answers 200 <see cref="Reached"/> after the pipeline of the service. The
/// product has no handler for a post under <c>/swagger</c>, so without it a post the local-only step let through would be the same 404 as
/// one it refused; with it, a 404 can come only from that step.
/// </summary>
public sealed class ClosedPathProbeFactory : HomeFactory
{
    /// <summary>The address of the stand-in handler.</summary>
    public const string Path = "/swagger/test-only-post";

    /// <summary>The body of its answer.</summary>
    public const string Reached = "reached";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddTransient<IStartupFilter, Filter>());
    }

    private sealed class Filter : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app => Wire(app, next);

        private static void Wire(IApplicationBuilder app, Action<IApplicationBuilder> next)
        {
            next(app);
            // After the pipeline of the service: only a request that passed every step in front of the endpoints ends up here.
            app.Use(async (context, rest) =>
            {
                if (HttpMethods.IsPost(context.Request.Method) && context.Request.Path == Path)
                {
                    context.Response.StatusCode = StatusCodes.Status200OK;
                    await context.Response.WriteAsync(Reached);
                }
                else
                {
                    await rest(context);
                }
            });
        }
    }
}
