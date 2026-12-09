using Atlas.Application.Common.Ai;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Ai;

public static class AiSetup
{
    /// <summary>
    /// The gateway chosen by <c>Atlas:Ai:Mode</c>. Chosen when first asked for, not at registration: configuration added
    /// later (tests, environment) must decide, or the author's subscription is spent by mistake.
    /// </summary>
    public static IServiceCollection AddAtlasAi(this IServiceCollection services)
    {
        services.AddSingleton<IClaudeCommand, ClaudeCommand>();
        services.AddSingleton<ClaudeCliGateway>();
        services.AddSingleton<ReplayGateway>();
        services.AddSingleton<IAiGateway>(sp => sp.GetRequiredService<IOptions<AtlasOptions>>().Value.Ai.Mode == AiMode.Replay
            ? sp.GetRequiredService<ReplayGateway>()
            : sp.GetRequiredService<ClaudeCliGateway>());
        return services;
    }
}
