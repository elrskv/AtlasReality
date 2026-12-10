using System.Net.NetworkInformation;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// The file of the router in the folder of <c>Atlas:Network:Path</c>. The folder must lie inside the <c>data</c> folder of the
/// repository (two levels above the content root): the repository is public and the MAC of the router can tell where the house is.
/// The check is made when the folder is first needed, not at launch (plan B002 1.1, amendment 12).
/// </summary>
public sealed class HomeRouterFile(IOptions<NetworkOptions> options, IHostEnvironment environment) : IHomeRouterFile
{
    /// <summary>The name of the file in the folder.</summary>
    public const string FileName = "home-router.txt";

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

        return folder;
    }
}
