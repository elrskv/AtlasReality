namespace Atlas.Infrastructure.Settings;

/// <summary>Where the AI answers come from; set by <c>Atlas:Ai:Mode</c>.</summary>
public enum AiMode
{
    /// <summary>The command <c>claude -p</c> on the author's subscription.</summary>
    Cli,

    /// <summary>Answers recorded in files: tests and instances that must not spend the subscription.</summary>
    Replay,
}
