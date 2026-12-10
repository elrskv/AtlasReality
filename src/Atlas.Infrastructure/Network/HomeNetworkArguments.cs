namespace Atlas.Infrastructure.Network;

/// <summary>Arguments of <c>Atlas.Api home-network remember</c> (spec B002, clarification 6). The command has no options.</summary>
public sealed record HomeNetworkArguments
{
    /// <summary>The line printed with every argument error.</summary>
    public const string Usage = "usage: Atlas.Api home-network remember";

    /// <summary>Null when the command line is not this command (the service starts, or another command).</summary>
    /// <param name="args">The command line of the process.</param>
    /// <exception cref="ArgumentException">The command is named, but not as <c>home-network remember</c>.</exception>
    public static HomeNetworkArguments? Parse(string[] args)
    {
        if (args is not ["home-network", .. var rest])
        {
            return null;
        }

        return rest is ["remember"] ? new HomeNetworkArguments() : throw new ArgumentException($"unknown arguments. {Usage}");
    }
}
