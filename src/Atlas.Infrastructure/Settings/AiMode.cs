namespace Atlas.Service.Platform.Settings;

public enum AiMode
{
    /// <summary>The command <c>claude -p</c> on the author's subscription.</summary>
    Cli,

    /// <summary>Answers recorded in files: tests and instances that must not spend the subscription.</summary>
    Replay,
}
