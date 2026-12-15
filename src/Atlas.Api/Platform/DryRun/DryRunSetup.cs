using Atlas.Api.Platform.Network;

namespace Atlas.Api.Platform.DryRun;

/// <summary>Wires what keeps a dry run to copies of the database (spec B001 1.4, TD-42).</summary>
internal static class DryRunSetup
{
    /// <summary>
    /// Registers the check of an instance with <c>Atlas:ForceDry=true</c> at launch. Not registered under the build of the OpenAPI
    /// description (<see cref="BuildMode"/>): it starts the host without a database and serves nothing.
    /// </summary>
    /// <param name="services">The service collection of the host.</param>
    public static IServiceCollection AddAtlasDryRun(this IServiceCollection services)
        => BuildMode.IsDescriptionBuild ? services : services.AddHostedService<ForceDryCheck>();
}
