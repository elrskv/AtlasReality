namespace Atlas.Infrastructure.Settings;

/// <summary>
/// Settings of the home network, section <c>Atlas:Network</c> (spec B002, clarification 6). Not a part of <see cref="AtlasOptions"/>:
/// the <c>migrate</c> mode reads that one, and a wrong network setting must not stop it.
/// </summary>
public sealed class NetworkOptions
{
    /// <summary>Name of the configuration section.</summary>
    public const string Section = "Atlas:Network";

    /// <summary>Value of <see cref="HomeAddress"/> that asks the service to find the address of the PC itself.</summary>
    public const string Auto = "auto";

    /// <summary>
    /// The address of the PC in the home network: empty (the service listens on <c>127.0.0.1</c> only), <c>auto</c> (found among the
    /// adapters of the PC) or a private IPv4 address. Anything else stops the service at launch.
    /// </summary>
    public string HomeAddress { get; init; } = "";

    /// <summary>
    /// Folder of <c>home-router.txt</c>, the router the home network is recognised by. Relative paths are read from the content root;
    /// the folder must lie inside the <c>data</c> folder of the repository, outside git (the repository is public).
    /// </summary>
    public string Path { get; init; } = "../../data/network";

    /// <summary>The absolute path of the folder.</summary>
    /// <param name="contentRoot">The folder a relative <see cref="Path"/> is read from.</param>
    public string FullPath(string contentRoot) => System.IO.Path.GetFullPath(Path, contentRoot);

    /// <summary>The <c>data</c> folder of the repository: two levels above the content root (<c>src/Atlas.Api</c>).</summary>
    /// <param name="contentRoot">The content root of the service.</param>
    public static string DataRoot(string contentRoot) => System.IO.Path.GetFullPath("../../data", contentRoot);
}
