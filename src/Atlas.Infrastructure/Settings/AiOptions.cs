using System.ComponentModel.DataAnnotations;

namespace Atlas.Service.Platform.Settings;

public sealed class AiOptions
{
    public AiMode Mode { get; init; } = AiMode.Cli;

    /// <summary>Path to <c>claude</c>; empty - the one installed with the Claude app is found.</summary>
    public string? Command { get; init; }

    [Required]
    public string Model { get; init; } = "sonnet";

    [Range(10, 600)]
    public int TimeoutSeconds { get; init; } = 180;

    public string? ReplayDir { get; init; }
}
