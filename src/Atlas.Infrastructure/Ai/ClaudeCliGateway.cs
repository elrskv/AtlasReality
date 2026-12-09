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
internal sealed partial class ClaudeCliGateway(IOptions<AtlasOptions> options, IClaudeCommand claude, ILogger<ClaudeCliGateway> logger)
    : IAiGateway, IDisposable
{
    private readonly SemaphoreSlim _gate = new(2);
    private readonly AiOptions _ai = options.Value.Ai;
    private readonly Lazy<string?> _command = new(() => claude.Find(options.Value.Ai.Command));

    public async Task<AiReply> AskAsync(AiRequest request, CancellationToken ct)
    {
        if (_command.Value is not { } command)
        {
            throw new AiUnavailableException(
                "Команда claude не найдена: задайте путь в настройке Atlas:Ai:Command.");
        }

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

    private async Task<AiReply> RunAsync(string command, AiRequest request, CancellationToken ct)
    {
        var started = Stopwatch.GetTimestamp();
        using var process = Process.Start(StartInfo(command, request));
        if (process is null)
        {
            throw new AiUnavailableException("Не удалось запустить команду claude.");
        }

        await process.StandardInput.WriteAsync(request.Prompt.AsMemory(), ct);
        process.StandardInput.Close();
        var stdout = process.StandardOutput.ReadToEndAsync(ct);
        var stderr = process.StandardError.ReadToEndAsync(ct);
        await WaitForExitAsync(process, ct);

        var raw = await stdout;
        var durationMs = (int)Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        LogCall(logger, request.Purpose, durationMs, process.ExitCode);
        var errors = await stderr;
        try
        {
            return Parse(raw, _ai.Model, durationMs);
        }
        catch (AiUnavailableException)
        {
            // What the process printed is for the log, not for the client.
            LogRejected(logger, process.ExitCode, Cut(raw), Cut(errors));
            throw;
        }
    }

    private ProcessStartInfo StartInfo(string command, AiRequest request)
    {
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
        {
            start.ArgumentList.Add(argument);
        }
        return start;
    }

    /// <summary>Waits for the command; past the time limit it is killed and the call is <see cref="AiTimeoutException"/>.</summary>
    private async Task WaitForExitAsync(Process process, CancellationToken ct)
    {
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
            throw new AiTimeoutException($"ИИ не ответил за {_ai.TimeoutSeconds} с.");
        }
    }

    /// <summary>The envelope <c>claude -p --output-format json</c> prints, read into a reply. Pure: no process, no log.</summary>
    internal static AiReply Parse(string raw, string model, int durationMs)
    {
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(raw);
        }
        catch (JsonException)
        {
            throw new AiUnavailableException("ИИ не ответил: команда claude завершилась с ошибкой.");
        }

        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                throw new AiUnavailableException("ИИ не ответил: команда claude завершилась с ошибкой.");
            }

            var text = root.TryGetProperty("result", out var result) && result.ValueKind == JsonValueKind.String
                ? result.GetString()!
                : "";
            if (root.TryGetProperty("is_error", out var error) && error.ValueKind == JsonValueKind.True)
            {
                throw new AiUnavailableException("ИИ не ответил: Claude Code сообщил об ошибке.");
            }

            // The command also lists a small helper model; the one asked for wrote the answer.
            var used = root.TryGetProperty("modelUsage", out var usage) && usage.ValueKind == JsonValueKind.Object
                ? usage.EnumerateObject()
                    .Select(p => p.Name)
                    .OrderByDescending(n => n.Contains(model, StringComparison.OrdinalIgnoreCase))
                    .FirstOrDefault()
                : null;
            return new AiReply(used ?? model, text, durationMs, raw);
        }
    }

    private static string Cut(string text) => text.Length > 2000 ? text[..2000] + "…" : text;

    [LoggerMessage(Level = LogLevel.Warning, Message = "claude exit {ExitCode} gave no answer. stdout: {Stdout} stderr: {Stderr}")]
    private static partial void LogRejected(ILogger logger, int exitCode, string stdout, string stderr);

    [LoggerMessage(Level = LogLevel.Information, Message = "AI {Purpose}: {DurationMs} ms, exit {ExitCode}")]
    private static partial void LogCall(ILogger logger, string purpose, int durationMs, int exitCode);
}
