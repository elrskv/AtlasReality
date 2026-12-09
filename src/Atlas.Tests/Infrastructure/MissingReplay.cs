namespace Atlas.Tests.Infrastructure;

/// <summary>The path of a replay folder that does not exist: any call of the AI fails with ai-unavailable, never a real call.</summary>
internal static class MissingReplay
{
    public static string NewPath() => Path.Combine(Path.GetTempPath(), "atlas-no-replay-" + Guid.NewGuid().ToString("N"));
}
