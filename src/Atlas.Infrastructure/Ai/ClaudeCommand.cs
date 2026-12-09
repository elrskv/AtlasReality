namespace Atlas.Infrastructure.Ai;

/// <summary>
/// Where <c>claude</c> is. On the author's PC it is not in PATH: the Claude desktop app keeps Claude Code under
/// <c>%LOCALAPPDATA%\Claude-Data\...\claude-code\&lt;version&gt;\claude.exe</c>, and the newest one is taken.
/// </summary>
internal sealed class ClaudeCommand : IClaudeCommand
{
    /// <inheritdoc />
    public string? Find(string? configured)
    {
        if (!string.IsNullOrWhiteSpace(configured))
        {
            return File.Exists(configured) ? configured : null;
        }

        var names = OperatingSystem.IsWindows() ? new[] { "claude.exe", "claude.cmd" } : ["claude"];
        var fromPath = (Environment.GetEnvironmentVariable("PATH") ?? "")
            .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .SelectMany(dir => names.Select(name => Path.Combine(dir, name)))
            .FirstOrDefault(File.Exists);
        if (fromPath is not null)
        {
            return fromPath;
        }

        var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Claude-Data");
        if (!Directory.Exists(data))
        {
            return null;
        }
        return Directory
            .EnumerateFiles(data, "claude.exe",
                new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 5, IgnoreInaccessible = true })
            .Where(f => f.Contains("claude-code", StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(File.GetLastWriteTimeUtc)
            .FirstOrDefault();
    }
}
