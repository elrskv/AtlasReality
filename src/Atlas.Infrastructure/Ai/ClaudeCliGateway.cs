using Atlas.Application.Common.Ai;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Atlas.Application.Common.Errors;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Ai;

/// <summary>
/// <c>claude -p</c> with the model named explicitly, no tools, no session, JSON output (decision on generation by subscription;
/// probe 001). Every call is a process on the author's subscription: at most two at a time, the rest wait.
/// </summary>
internal sealed partial class ClaudeCliGateway(IOptions<AtlasOptions> options, IClaudeCommand claude, ILogger<ClaudeCliGateway> logger) : IAiGateway, IDisposable
{
    private readonly SemaphoreSlim _gate = new(2);
    private readonly AiOptions _ai = options.Value.Ai;
    private readonly Lazy<string?> _command = new(() => claude.Find(options.Value.Ai.Command));

    public async Task<Result<AiReply>> AskAsync(AiRequest request, CancellationToken ct)
    {
        if (_command.Value is not { } command)
            return new Failure(ProblemCode.AiUnavailable, "Команда claude не найдена: задайте путь в настройке Atlas:Ai:Command.");

        await _gate.WaitAsync(ct);
        try
        {
            return await RunAsync(command, request, ct);
        }
        finally
        {
            _gate.Release();
        }
    }

    public void Dispose() => _gate.Dispose();

    private async Task<Result<AiReply>> RunAsync(string command, AiRequest request, CancellationToken ct)
    {
        var started = Stopwatch.GetTimestamp();
        var start = new ProcessStartInfo(command)
        {
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
            UseShellExecute = false,
            CreateNoWindow = true,
            // Not the repository: its CLAUDE.md must not get into the prompt.
            WorkingDirectory = Path.GetTempPath(),
        };
        foreach (var argument in (string[])["-p", "--output-format", "json", "--tools", "", "--strict-mcp-config",
                     "--disable-slash-commands", "--no-session-persistence", "--system-prompt", request.System, "--model", _ai.Model])
            start.ArgumentList.Add(argument);

        using var process = Process.Start(start);
        if (process is null)
            return new Failure(ProblemCode.AiUnavailable, "Не удалось запустить команду claude.");

        await process.StandardInput.WriteAsync(request.Prompt.AsMemory(), ct);
        process.StandardInput.Close();
        var stdout = process.StandardOutput.ReadToEndAsync(ct);
        var stderr = process.StandardError.ReadToEndAsync(ct);

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(_ai.TimeoutSeconds));
        try
        {
            await process.WaitForExitAsync(timeout.Token);
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            ct.ThrowIfCancellationRequested();
            return new Failure(ProblemCode.AiTimeout, $"ИИ не ответил за {_ai.TimeoutSeconds} с.");
        }

        var raw = await stdout;
        var durationMs = (int)Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        LogCall(logger, request.Purpose, durationMs, process.ExitCode);
        return Read(raw, await stderr, durationMs);
    }

    private Result<AiReply> Read(string raw, string stderr, int durationMs)
    {
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(raw);
        }
        catch (JsonException)
        {
            return new Failure(ProblemCode.AiUnavailable, "Команда claude ответила не JSON: " + Cut(raw + stderr));
        }

        using (document)
        {
            var root = document.RootElement;
            var text = root.TryGetProperty("result", out var result) && result.ValueKind == JsonValueKind.String ? result.GetString()! : "";
            if (root.TryGetProperty("is_error", out var error) && error.ValueKind == JsonValueKind.True)
                return new Failure(ProblemCode.AiUnavailable, "Claude Code сообщил об ошибке: " + Cut(text));

            // The command also lists a small helper model; the one asked for wrote the answer.
            var model = root.TryGetProperty("modelUsage", out var usage) && usage.ValueKind == JsonValueKind.Object
                ? usage.EnumerateObject().Select(p => p.Name).OrderByDescending(n => n.Contains(_ai.Model, StringComparison.OrdinalIgnoreCase)).FirstOrDefault()
                : null;
            return new AiReply(model ?? _ai.Model, text, durationMs, raw);
        }
    }

    private static string Cut(string text) => text.Length > 400 ? text[..400] + "…" : text;

    [LoggerMessage(Level = LogLevel.Information, Message = "AI {Purpose}: {DurationMs} ms, exit {ExitCode}")]
    private static partial void LogCall(ILogger logger, string purpose, int durationMs, int exitCode);
}
