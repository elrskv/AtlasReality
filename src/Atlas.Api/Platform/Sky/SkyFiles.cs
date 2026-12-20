using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Primitives;

namespace Atlas.Api.Platform.Sky;

/// <summary>
/// Files of the sky folder, found lazily: the folder may not exist when the service starts (the sky is built later) and may be cleaned
/// and refilled while the service runs. Links are refused: the sky root itself, the file and every folder on its path must not be a
/// reparse point (a symbolic link or a junction), otherwise the answer is "not found". So a link inside the folder cannot hand out a
/// file from elsewhere, one of the data folder included (plan of B002: the sky folder serves only the sky's own files).
/// A hard link is not a reparse point and is not detected: what lies in the folder is trusted.
/// </summary>
internal sealed class SkyFiles(IOptions<SkyOptions> options, IHostEnvironment environment) : ISkyFiles, IDisposable
{
    private static readonly char[] Separators = ['/', '\\'];

    private readonly string _root = options.Value.FullPath(environment.ContentRootPath);
    private readonly Lock _gate = new();
    private PhysicalFileProvider? _physical;

    /// <inheritdoc />
    public bool HasIndex => GetFileInfo("/index.html") is { Exists: true, IsDirectory: false };

    /// <summary>The file at a path of the sky folder; "not found" for anything that is not a plain file of the folder.</summary>
    /// <param name="subpath">Path relative to the sky folder.</param>
    public IFileInfo GetFileInfo(string subpath)
        => Open(subpath) is { } provider ? provider.GetFileInfo(subpath) : new NotFoundFileInfo(subpath);

    /// <summary>The content of a folder of the sky folder; "not found" for a folder that is a link or lies outside.</summary>
    /// <param name="subpath">Path relative to the sky folder.</param>
    public IDirectoryContents GetDirectoryContents(string subpath)
        => Open(subpath) is { } provider ? provider.GetDirectoryContents(subpath) : NotFoundDirectoryContents.Singleton;

    /// <summary>The service does not watch the folder: every request looks at the disk.</summary>
    /// <param name="filter">Ignored.</param>
    public IChangeToken Watch(string filter) => NullChangeToken.Singleton;

    /// <summary>Releases the provider over the folder.</summary>
    public void Dispose() => _physical?.Dispose();

    // The provider when the path is safe and every part of it is a plain file or folder; null otherwise.
    private PhysicalFileProvider? Open(string subpath)
    {
        string[] parts = subpath.Split(Separators, StringSplitOptions.RemoveEmptyEntries);
        if (parts.Any(p => p is "." or ".."))
        {
            return null;
        }

        // The root is looked at every time too: a junction as the folder itself, or a folder swapped for a link by a rebuild, would
        // hand out whatever it points at.
        // The root is looked at every time too: a junction as the folder itself, or a folder swapped for a link by a rebuild, would
        // hand out whatever it points at.
        PhysicalFileProvider? provider = IsLink(_root) ? null : Provider();
        if (provider is null)
        {
            return null;
        }

        string current = _root;
        foreach (string part in parts)
        {
            current = Path.Combine(current, part);
            if (IsLink(current))
            {
                return null;
            }
        }

        return provider;
    }

    private PhysicalFileProvider? Provider()
    {
        if (_physical is not null)
        {
            return _physical;
        }

        lock (_gate)
        {
            if (_physical is null && Directory.Exists(_root))
            {
                _physical = new PhysicalFileProvider(_root);
            }

            return _physical;
        }
    }

    // A path that does not exist is not a link: the provider answers "not found" for it by itself. A path that cannot be read is
    // refused, the safe answer.
    private static bool IsLink(string path)
    {
        try
        {
            return File.GetAttributes(path).HasFlag(FileAttributes.ReparsePoint);
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException)
        {
            return false;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return true;
        }
    }
}
