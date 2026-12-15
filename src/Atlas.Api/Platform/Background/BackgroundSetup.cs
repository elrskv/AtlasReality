using Atlas.Api.Platform.Network;

namespace Atlas.Api.Platform.Background;

/// <summary>Registration of the background work of the service (ADR 0011).</summary>
internal static class BackgroundSetup
{
    /// <summary>
    /// The service that checks the cards in the background. Only a service that serves has it: the <c>migrate</c> mode and the build of
    /// the OpenAPI description build the host without serving, and nothing must ask the AI or the database there. An instance that
    /// cannot write registers it too, and it ends at once (it has no queue).
    /// </summary>
    /// <param name="services">The service collection of the host.</param>
    /// <param name="serves">False in a command mode (<c>migrate</c>, <c>home-network remember</c>).</param>
    public static IServiceCollection AddAtlasBackground(this IServiceCollection services, bool serves)
    {
        if (serves && !BuildMode.IsDescriptionBuild)
        {
            services.AddHostedService<VerificationWorker>();
        }

        return services;
    }
}
