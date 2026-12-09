using System.ComponentModel.DataAnnotations;

namespace Atlas.Infrastructure.Settings;

/// <summary>Settings of the AI gateway, section <c>Atlas:Ai</c>.</summary>
public sealed class AiOptions
{
    /// <summary>Which gateway answers; the real command by default.</summary>
    public AiMode Mode { get; init; } = AiMode.Cli;

    /// <summary>Path to <c>claude</c>; empty - the one installed with the Claude app is found.</summary>
    public string? Command { get; init; }

    /// <summary>The model passed to <c>claude --model</c>; Sonnet by default (decision on cards, probe 001).</summary>
    [Required]
    public string Model { get; init; } = "sonnet";

    /// <summary>How long a call may run before it is killed and answered with 504; measured calls take 7-8 s.</summary>
    [Range(10, 600)]
    public int TimeoutSeconds { get; init; } = 180;

    /// <summary>Folder of recorded answers for <see cref="AiMode.Replay"/>, relative to the content root.</summary>
    public string? ReplayDir { get; init; }
}
