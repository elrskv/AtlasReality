using System.Diagnostics;

namespace Atlas.Tests.Infrastructure;

/// <summary>Helpers that fill the sky folder of a factory and make links in it.</summary>
internal static class SkyFolderTools
{
    /// <summary>Writes a file (and the folders on its path) into the sky folder.</summary>
    public static void Put(this AtlasFactory factory, string relative, string content)
    {
        string path = Path.Combine(factory.SkyFolder, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, content);
    }

    /// <summary>Makes a folder junction (no privileges needed) or, where that fails, a symbolic link; false when neither works.</summary>
    public static bool TryLinkFolder(string link, string target)
    {
        if (OperatingSystem.IsWindows())
        {
            var start = new ProcessStartInfo("cmd.exe") { CreateNoWindow = true, RedirectStandardOutput = true };
            foreach (string argument in new[] { "/c", "mklink", "/J", link, target })
            {
                start.ArgumentList.Add(argument);
            }

            using Process process = Process.Start(start)!;
            process.StandardOutput.ReadToEnd();
            process.WaitForExit();
            if (process.ExitCode == 0 && Directory.Exists(link))
            {
                return true;
            }
        }

        return TryCreate(() => Directory.CreateSymbolicLink(link, target));
    }

    /// <summary>Makes a symbolic link to a file; false where the system refuses it (on Windows it needs a privilege).</summary>
    public static bool TryLinkFile(string link, string target) => TryCreate(() => File.CreateSymbolicLink(link, target));

    private static bool TryCreate(Action create)
    {
        try
        {
            create();
            return true;
        }
        catch (Exception e) when (e is UnauthorizedAccessException or IOException or PlatformNotSupportedException)
        {
            return false;
        }
    }
}
