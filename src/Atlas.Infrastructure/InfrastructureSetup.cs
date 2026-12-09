using Atlas.Infrastructure.Ai;
using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure;

public static class InfrastructureSetup
{
    /// <summary>Settings, the two contexts with their readers, the AI gateway (ADR 0003, ADR 0008).</summary>
    public static IServiceCollection AddAtlasInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<AtlasOptions>().Bind(configuration.GetSection(AtlasOptions.Section)).ValidateOnStart();
        services.AddSingleton<IValidateOptions<AtlasOptions>, AtlasOptionsValidator>();
        services.AddAtlasData();
        services.AddAtlasAi();
        return services;
    }
}
