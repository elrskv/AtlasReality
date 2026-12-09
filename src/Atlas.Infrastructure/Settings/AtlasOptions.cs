using System.ComponentModel.DataAnnotations;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Settings;

/// <summary>
/// Settings of the service, section <c>Atlas</c>. Checked at start: a wrong setting stops the service (backend standard, section 10).
/// </summary>
public sealed class AtlasOptions
{
    /// <summary>Name of the configuration section.</summary>
    public const string Section = "Atlas";

    /// <summary>The database of the author's layer.</summary>
    [Required, ValidateObjectMembers]
    public DbOptions Db { get; init; } = new();

    /// <summary>The AI gateway.</summary>
    [Required, ValidateObjectMembers]
    public AiOptions Ai { get; init; } = new();

    /// <summary>Every write is a dry run, whatever the caller asks: an instance for testing that cannot write (section 55).</summary>
    public bool ForceDry { get; init; }
}
