using Atlas.Infrastructure.Network;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Settings;

/// <summary>
/// Checks <see cref="NetworkOptions"/>: the home address is empty, <c>auto</c> or a private IPv4 address; the folder path can be turned
/// into an absolute one. The message names the setting (backend standard, section 10). Its own type, not a part of
/// <see cref="AtlasOptions"/>, so the <c>migrate</c> mode never runs this check.
/// </summary>
public sealed class NetworkOptionsValidator(IHostEnvironment environment) : IValidateOptions<NetworkOptions>
{
    /// <summary>Fails when the address is not one the service accepts, or the folder path is unusable.</summary>
    /// <param name="name">Name of the options instance; only the default one is checked.</param>
    /// <param name="options">The settings.</param>
    public ValidateOptionsResult Validate(string? name, NetworkOptions options)
    {
        if (name is not null && name != Options.DefaultName)
        {
            return ValidateOptionsResult.Skip;
        }

        string home = options.HomeAddress.Trim();
        if (home.Length > 0 && home != NetworkOptions.Auto && !PrivateAddress.TryParse(home, out _))
        {
            return ValidateOptionsResult.Fail(
                $"{NetworkOptions.Section}:HomeAddress is '{options.HomeAddress}': it must be empty, '{NetworkOptions.Auto}' or a " +
                    "private IPv4 address (10.x.x.x, 172.16-31.x.x, 192.168.x.x).");
        }

        if (string.IsNullOrWhiteSpace(options.Path))
        {
            return ValidateOptionsResult.Fail($"{NetworkOptions.Section}:Path is empty.");
        }

        try
        {
            options.FullPath(environment.ContentRootPath);
            return ValidateOptionsResult.Success;
        }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return ValidateOptionsResult.Fail($"{NetworkOptions.Section}:Path is not a usable path: {e.Message}");
        }
    }
}
