using System.Net.NetworkInformation;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// The router of the home network as the service remembers it: <c>home-router.txt</c>, one line, the MAC (spec B002, clarification 6).
/// </summary>
public interface IHomeRouterFile
{
    /// <summary>
    /// Checks that the folder lies inside the <c>data</c> folder and is not reached through a link below it, writing nothing. The service
    /// calls it first whenever the home address is set, and the command <c>home-network remember</c> on every run (spec B002 1.1.2).
    /// </summary>
    /// <exception cref="InvalidOperationException">
    /// The folder is outside the <c>data</c> folder or reaches it through a link (TD-33); the message names the setting.
    /// </exception>
    void CheckFolder();

    /// <summary>The remembered MAC; null when there is no file or it does not hold an address.</summary>
    /// <exception cref="InvalidOperationException">
    /// The folder is outside the <c>data</c> folder or reaches it through a link (TD-33); the message names the setting.
    /// </exception>
    PhysicalAddress? Read();

    /// <summary>Remembers the router: writes the file through a temporary one, so a reader never sees half a line.</summary>
    /// <param name="mac">The MAC of the gateway of the home network.</param>
    /// <exception cref="InvalidOperationException">
    /// The folder is outside the <c>data</c> folder or reaches it through a link (TD-33); the message names the setting.
    /// </exception>
    void Write(PhysicalAddress mac);
}
