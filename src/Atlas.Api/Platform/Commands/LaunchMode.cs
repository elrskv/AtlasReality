using Atlas.Infrastructure.Persistence.Migrating;

namespace Atlas.Api.Platform.Commands;

/// <summary>What the program was started to do (see <see cref="CommandLine"/>).</summary>
internal abstract record LaunchMode
{
    /// <summary>The service: the host starts, listens and answers.</summary>
    internal sealed record Serve : LaunchMode;

    /// <summary>The command <c>migrate</c>: the host is built, the command runs, the host never serves.</summary>
    /// <param name="Arguments">The arguments of the command.</param>
    internal sealed record Migrate(MigrateArguments Arguments) : LaunchMode;

    /// <summary>The command <c>home-network remember</c>: the host is built, the command runs, the host never serves.</summary>
    internal sealed record RememberHomeNetwork : LaunchMode;
}
