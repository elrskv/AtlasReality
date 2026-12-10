using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service with two extra addresses that only the tests know, behind the exception handler and the status-code pages: one answers
/// 413 with no body, the other throws <see cref="BadHttpRequestException"/> with status 413 (what Kestrel does for a body that is too
/// large). They are how the tests reach a status of the framework that no address of the product produces (spec B001, criterion 15в).
/// </summary>
public sealed class StatusProbeFactory : AtlasFactory
{
    /// <summary>The address that answers 413 with an empty body.</summary>
    public const string Empty413 = "/test-only/413-empty";

    /// <summary>The address that throws <see cref="BadHttpRequestException"/> with 413.</summary>
    public const string Throws413 = "/test-only/413-throws";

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
            // After the pipeline of the service: a request that matches no address of the product ends up here, already inside the
            // exception handler and the status-code pages.
            app.Use(async (context, rest) =>
            {
                if (context.Request.Path == Empty413)
                {
                    context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
                }
                else if (context.Request.Path == Throws413)
                {
                    throw new BadHttpRequestException("too large", StatusCodes.Status413PayloadTooLarge);
                }
                else
                {
                    await rest(context);
                }
            });
        }
    }
}
