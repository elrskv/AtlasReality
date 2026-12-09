using Atlas.Application.Common.Ai;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Ai;

/// <summary>Registration of the AI gateways (ADR 0008, backend standard section 8).</summary>
public static class AiSetup
{
    /// <summary>
    /// The gateway chosen by <c>Atlas:Ai:Mode</c>. Chosen when first asked for, not at registration: configuration added
    /// later (tests, environment) must decide, or the author's subscription is spent by mistake.
    /// </summary>
    /// <param name="services">The service collection of the host.</param>
    public static IServiceCollection AddAtlasAi(this IServiceCollection services)
    {
        services.AddSingleton<IClaudeCommand, ClaudeCommand>();
        services.AddSingleton<ClaudeCliGateway>();
        services.AddSingleton<ReplayGateway>();
        // A factory, not a fixed type: the mode is read when the first request asks for the gateway (see the summary).
        services.AddSingleton<IAiGateway>(sp => sp.GetRequiredService<IOptions<AtlasOptions>>().Value.Ai.Mode == AiMode.Replay
            ? sp.GetRequiredService<ReplayGateway>()
            : sp.GetRequiredService<ClaudeCliGateway>());
        return services;
    }
}
