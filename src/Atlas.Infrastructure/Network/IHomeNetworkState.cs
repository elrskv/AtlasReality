namespace Atlas.Infrastructure.Network;

/// <summary>
/// Whether the home network is confirmed right now: the PC still has the home address and the router behind it is the remembered one
/// (spec B002, plan 1.1, "Checking the network while the service runs"). The step in front of the pipeline closes the home address
/// while this is false.
/// </summary>
public interface IHomeNetworkState
{
    /// <summary>
    /// True when the last confirmation is recent. A confirmation older than <see cref="HomeNetworkState.Staleness"/> counts as none, so a
    /// check that hangs closes the access by itself, with no timer of its own.
    /// </summary>
    bool IsConfirmed { get; }

    /// <summary>The network was confirmed just now.</summary>
    void Confirm();

    /// <summary>The network is not confirmed: the home address is closed until it is confirmed again.</summary>
    void Revoke();
}
