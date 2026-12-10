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
    /// A command is named with arguments it does not accept, a command word stands after other arguments, or the first argument is
    /// neither a command word nor a setting (it does not start with <c>-</c>); the message says how to call it. A misplaced or
    /// misspelled command word never becomes a start of the service, which would open the working database.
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

        // The arguments of the service are settings and always start with "-" ("--urls ..."): a first argument that is neither a command
        // word nor such a setting is a typo of a command ("homenetwork remember"), and a typo must never open the working database.
        if (args is [{ } first, ..] && !first.StartsWith('-'))
        {
            throw new ArgumentException(
                $"the first argument \"{first}\" is not a command word and not a setting (a setting starts with \"-\"); nothing was "
                + $"started. {MigrateArguments.Usage} | {HomeNetworkArguments.Usage}");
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
