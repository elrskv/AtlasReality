namespace Atlas.Infrastructure.Ai;

/// <summary>Finds the <c>claude</c> executable (file system and PATH).</summary>
internal interface IClaudeCommand
{
    /// <summary>
    /// The configured path if it exists, else the one in PATH, else the newest one in the Claude desktop app; null when none.
    /// </summary>
    string? Find(string? configured);
}
