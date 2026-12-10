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
    private static readonly string[] CommandWords = ["migrate", "home-network"];

    /// <summary>Reads the arguments.</summary>
    /// <param name="args">The command line of the process.</param>
    /// <exception cref="ArgumentException">
    /// A command is named with arguments it does not accept, or a command word stands after other arguments; the message says how to
    /// call it. A misplaced command word never becomes a start of the service, which would open the working database.
    /// </exception>
    public static LaunchMode Parse(string[] args)
    {
        if (MigrateArguments.Parse(args) is { } migrate)
        {
            return new LaunchMode.Migrate(migrate);
        }

        if (HomeNetworkArguments.Parse(args) is not null)
        {
            return new LaunchMode.RememberHomeNetwork();
        }

        if (args.Skip(1).FirstOrDefault(arg => CommandWords.Contains(arg, StringComparer.Ordinal)) is { } word)
        {
            throw new ArgumentException(
                $"the command word \"{word}\" must come first, before any other argument; nothing was started. "
                + $"{MigrateArguments.Usage} | {HomeNetworkArguments.Usage}");
        }

        return new LaunchMode.Serve();
    }
}
