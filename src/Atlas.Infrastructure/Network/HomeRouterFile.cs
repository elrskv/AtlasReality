using System.Net.NetworkInformation;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// The file of the router in the folder of <c>Atlas:Network:Path</c>. The folder must lie inside the <c>data</c> folder of the
/// repository (two levels above the content root): the repository is public and the MAC of the router can tell where the house is.
/// No part below <c>data</c> may be a link (TD-33); <c>data</c> itself may, as in a git worktree. The check is made by
/// <see cref="CheckFolder"/>, which the planner calls whenever the home address is set and the command <c>home-network remember</c>
/// on every run (spec B002 1.1.2); reading and writing check again.
/// </summary>
public sealed class HomeRouterFile(IOptions<NetworkOptions> options, IHostEnvironment environment) : IHomeRouterFile
{
    /// <summary>The name of the file in the folder.</summary>
    public const string FileName = "home-router.txt";

    /// <inheritdoc />
    public void CheckFolder() => _ = Folder();

    /// <inheritdoc />
    public PhysicalAddress? Read()
    {
        string file = Path.Combine(Folder(), FileName);
        if (!File.Exists(file))
        {
            return null;
        }

        // A file that holds no address counts as no file: `home-network remember` fixes both the same way.
        return RouterMac.TryParse(File.ReadAllText(file), out PhysicalAddress mac) ? mac : null;
    }

    /// <inheritdoc />
    public void Write(PhysicalAddress mac)
    {
        string folder = Folder();
        Directory.CreateDirectory(folder);
        string temporary = Path.Combine(folder, FileName + "." + Guid.NewGuid().ToString("N") + ".tmp");
        File.WriteAllText(temporary, RouterMac.Format(mac) + Environment.NewLine);
        File.Move(temporary, Path.Combine(folder, FileName), overwrite: true);
    }

    private string Folder()
    {
        string folder = options.Value.FullPath(environment.ContentRootPath);
        string data = NetworkOptions.DataRoot(environment.ContentRootPath);
        string relative = Path.GetRelativePath(data, folder);
        if (relative == ".." || relative.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal)
            || Path.IsPathRooted(relative))
        {
            throw new InvalidOperationException(
                $"{NetworkOptions.Section}:Path is '{folder}': the folder of the router must lie inside the data folder " +
                    $"'{data}', outside git (spec B002, clarification 6).");
        }

        // The path says "inside data", but a junction or a symbolic link below data may lead anywhere, the working copy of git too (TD-33):
        // every part that exists, from the folder up to data, must be a real folder. A part not made yet is made by Write as a real one.
        for (string? part = Path.TrimEndingDirectorySeparator(folder); part is not null && !SamePath(part, data);
            part = Path.GetDirectoryName(part))
        {
            if (IsLink(part))
            {
                throw new InvalidOperationException(
                    $"{NetworkOptions.Section}:Path is '{folder}': '{part}' is a link (a junction or a symbolic link) or cannot be read, " +
                        "so the folder of the router may lie outside the data folder (spec B002, clarification 6; TD-33).");
            }
        }

        return folder;
    }

    // The same answer as the files of the sky give: a path that does not exist is no link (Write makes it a real folder), a path that
    // cannot be read is refused, the safe answer. File.GetAttributes sees a file-type link too, where Directory.Exists says false.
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

    private static bool SamePath(string one, string other)
        => string.Equals(
            Path.TrimEndingDirectorySeparator(one), Path.TrimEndingDirectorySeparator(other), StringComparison.OrdinalIgnoreCase);
}
