using System.Net;
using Atlas.Infrastructure.Network;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// Sets the endpoints of Kestrel in code from the <see cref="ListenPlan"/> (plan of B002, section on addresses and agreements).
/// The plan is the only source: a <c>Kestrel</c> section that defines endpoints, or <c>PreferHostingUrls</c>, would add or choose
/// endpoints behind its back, so the service refuses to start with either. Read when the server is built, never in <c>migrate</c>
/// mode or at the build of the OpenAPI description (no server is started there).
/// </summary>
internal sealed class KestrelSetup(ListenPlan plan, IConfiguration configuration) : IConfigureOptions<KestrelServerOptions>
{
    private const string EndpointsSection = "Kestrel:Endpoints";
    private const string PreferHostingUrlsKey = "preferHostingUrls";

    /// <summary>Refuses the configuration that bypasses the plan, then listens where the plan says.</summary>
    /// <param name="options">The options of the server.</param>
    public void Configure(KestrelServerOptions options)
    {
        if (configuration.GetSection(EndpointsSection).GetChildren().Any())
        {
            throw new InvalidOperationException(
                $"The configuration section {EndpointsSection} defines endpoints: the service listens only where its plan says " +
                    "(spec B002). Remove the section.");
        }

        string? prefer = configuration[PreferHostingUrlsKey];
        if (string.Equals(prefer, "true", StringComparison.OrdinalIgnoreCase) || prefer == "1")
        {
            throw new InvalidOperationException(
                "PreferHostingUrls is on: Kestrel would take Urls instead of the endpoints of the plan (spec B002). Turn it off.");
        }

        // The host defaults watch the Kestrel section and open what is added to it later. Replace their loader with one that reads
        // nothing and never reloads: the endpoints are the plan's alone, for the whole life of the service (article 8).
        options.Configure();
        foreach (IPAddress address in plan.Addresses)
        {
            options.Listen(address, plan.Port);
        }
    }
}
