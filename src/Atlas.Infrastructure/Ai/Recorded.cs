using System.Text.Json;

namespace Atlas.Infrastructure.Ai;

/// <summary>One recorded answer read from a replay file.</summary>
internal sealed record Recorded(string File, string Key, string Text, int DelayMs)
{
    public static Recorded Read(string path)
    {
        using var document = JsonDocument.Parse(System.IO.File.ReadAllText(path));
        JsonElement root = document.RootElement;
        JsonElement text = root.GetProperty("text");
        return new Recorded(
            Path.GetFileName(path),
            root.GetProperty("key").GetString() ?? "*",
            text.ValueKind == JsonValueKind.String ? text.GetString()! : text.GetRawText(),
            root.TryGetProperty("delayMs", out JsonElement delay) ? delay.GetInt32() : 0);
    }
}
