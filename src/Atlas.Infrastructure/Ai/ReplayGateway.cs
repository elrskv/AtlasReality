using System.Diagnostics;
using System.Text.Json;
using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Ai;

/// <summary>
/// Answers recorded in files, for tests and for instances that must not spend the subscription. A file
/// <c>&lt;purpose&gt;*.json</c> in <c>Atlas:Ai:ReplayDir</c> holds <c>{"key": "...", "text": ..., "delayMs": 0}</c>: the answer
/// for the request whose key (the question) matches; <c>"key": "*"</c> answers any other. <c>text</c> is what the model wrote,
/// a string or a JSON object.
/// </summary>
internal sealed class ReplayGateway(IOptions<AtlasOptions> options, IHostEnvironment environment) : IAiGateway
{
    /// <inheritdoc />
    /// <exception cref="AiUnavailableException">The replay folder or an answer for the key is missing.</exception>
    public async Task<AiReply> AskAsync(AiRequest request, CancellationToken ct)
    {
        long started = Stopwatch.GetTimestamp();
        string dir = Path.GetFullPath(options.Value.Ai.ReplayDir ?? "replay", environment.ContentRootPath);
        if (!Directory.Exists(dir))
        {
            throw new AiUnavailableException($"Нет папки записанных ответов {dir}.");
        }

        // Files are read in name order so the choice among several matches does not depend on the file system; an exact key beats "*".
        Recorded? fallback = null;
        foreach (string? file in Directory.EnumerateFiles(dir, request.Purpose + "*.json").Order(StringComparer.Ordinal))
        {
            var recorded = Recorded.Read(file);
            if (recorded.Key == "*")
            {
                fallback ??= recorded;
            }
            else if (string.Equals(recorded.Key.Trim(), request.ReplayKey.Trim(), StringComparison.OrdinalIgnoreCase))
            {
                return await AnswerAsync(recorded, started, ct);
            }
        }

        if (fallback is null)
        {
            throw new AiUnavailableException($"Нет записанного ответа на «{request.ReplayKey}».");
        }
        return await AnswerAsync(fallback, started, ct);
    }

    private static async Task<AiReply> AnswerAsync(Recorded recorded, long started, CancellationToken ct)
    {
        // The recorded delay imitates the seconds a real answer takes: it lets a test show that an answer outlives a client that left
        // (section 60).
        if (recorded.DelayMs > 0)
        {
            await Task.Delay(recorded.DelayMs, ct);
        }

        int durationMs = (int)Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        return new AiReply("replay", recorded.Text, durationMs, JsonSerializer.Serialize(new { replay = recorded.File }));
    }

    private sealed record Recorded(string File, string Key, string Text, int DelayMs)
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
}
