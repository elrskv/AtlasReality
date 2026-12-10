namespace Atlas.Infrastructure.Settings;

/// <summary>
/// Settings of the sky files the service hands out, section <c>Atlas:Sky</c> (spec B002). Not a part of <see cref="AtlasOptions"/>:
/// only the sky files read it.
/// </summary>
public sealed class SkyOptions
{
    /// <summary>Name of the configuration section.</summary>
    public const string Section = "Atlas:Sky";

    /// <summary>
    /// Folder with the built sky (<c>index.html</c> and <c>assets/</c>). Relative paths are read from the content root; the folder may
    /// not exist yet, the service answers 503 for the page until the build is there (spec B002, criterion 4).
    /// </summary>
    public string Path { get; init; } = "../sky/dist";

    /// <summary>The absolute path of the folder.</summary>
    /// <param name="contentRoot">The folder a relative <see cref="Path"/> is read from.</param>
    public string FullPath(string contentRoot) => System.IO.Path.GetFullPath(Path, contentRoot);
}
