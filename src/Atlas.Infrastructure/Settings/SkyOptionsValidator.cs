using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Settings;

/// <summary>
/// Checks <see cref="SkyOptions"/>: a relative path of the sky folder is resolved against the content root, so the check needs the host
/// environment (plan B002, stage 1). A path that cannot be resolved stops the service at launch. The options are their own type, not a
/// part of <see cref="AtlasOptions"/>, so the <c>migrate</c> mode, which reads only <see cref="AtlasOptions"/>, never runs this check.
/// </summary>
public sealed class SkyOptionsValidator(IHostEnvironment environment) : IValidateOptions<SkyOptions>
{
    /// <summary>Fails when the path of the sky folder cannot be turned into an absolute one.</summary>
    /// <param name="name">Name of the options instance; only the default one is checked.</param>
    /// <param name="options">The settings.</param>
    public ValidateOptionsResult Validate(string? name, SkyOptions options)
    {
        if (name is not null && name != Options.DefaultName)
        {
            return ValidateOptionsResult.Skip;
        }

        if (string.IsNullOrWhiteSpace(options.Path))
        {
            return ValidateOptionsResult.Fail($"{SkyOptions.Section}:Path is empty.");
        }

        try
        {
            options.FullPath(environment.ContentRootPath);
            return ValidateOptionsResult.Success;
        }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return ValidateOptionsResult.Fail($"{SkyOptions.Section}:Path is not a usable path: {e.Message}");
        }
    }
}
