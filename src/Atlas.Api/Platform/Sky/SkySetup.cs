using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform.Sky;

/// <summary>Registration and pipeline of the sky files (spec B002, scenario 1).</summary>
internal static class SkySetup
{
    /// <summary>
    /// The settings of the sky folder (checked at launch, with the content root) and the provider over it. Nothing here is resolved by
    /// the <c>migrate</c> mode or by the build of the OpenAPI document.
    /// </summary>
    /// <param name="services">The service collection of the host.</param>
    /// <param name="configuration">Where <c>Atlas:Sky</c> is read from.</param>
    public static IServiceCollection AddAtlasSky(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<SkyOptions>().Bind(configuration.GetSection(SkyOptions.Section)).ValidateOnStart();
        services.AddSingleton<IValidateOptions<SkyOptions>, SkyOptionsValidator>();
        services.AddSingleton<ISkyFiles, SkyFiles>();
        return services;
    }

    /// <summary>
    /// The 503 page while there is no <c>index.html</c>; the files themselves are served only when it is there, so the files of an
    /// incomplete build are not given out (and not cached for a year). Every request looks, no restart is needed.
    /// </summary>
    /// <param name="app">The pipeline.</param>
    public static IApplicationBuilder UseAtlasSky(this IApplicationBuilder app)
    {
        ISkyFiles sky = app.ApplicationServices.GetRequiredService<ISkyFiles>();
        app.UseMiddleware<SkyMissingStep>();
        return app.UseWhen(_ => sky.HasIndex, branch => branch.UseSkyFiles());
    }
}
