using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Persistence.Migrating;

namespace Atlas.Api.Platform.Commands;

/// <summary>
/// The mode of the program from its arguments: the service, <c>migrate</c> or <c>home-network remember</c> (plan B002 1.1). A pure
/// function, read first, before the host is built, so a command never starts the web server. Two commands do not need a registry of
/// commands with reflection.
/// </summary>
internal static class CommandLine
{
    /// <summary>Reads the arguments.</summary>
    /// <param name="args">The command line of the process.</param>
    /// <exception cref="ArgumentException">A command is named with arguments it does not accept; the message gives its usage.</exception>
    public static LaunchMode Parse(string[] args)
    {
        if (MigrateArguments.Parse(args) is { } migrate)
        {
            return new LaunchMode.Migrate(migrate);
        }

        return HomeNetworkArguments.Parse(args) is null ? new LaunchMode.Serve() : new LaunchMode.RememberHomeNetwork();
    }
}
