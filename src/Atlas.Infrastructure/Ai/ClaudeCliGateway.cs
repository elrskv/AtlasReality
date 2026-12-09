using System.Diagnostics;
using System.Text.Json;
using System.Text;
using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Ai;

/// <summary>
/// <c>claude -p</c> with the model named explicitly, no tools, no session, JSON output (decision on generation by subscription;
/// probe 001). Every call is a process on the author's subscription: at most two at a time, the rest wait.
/// </summary>
internal sealed partial class ClaudeCliGateway(IOptions<AtlasOptions> options, IClaudeCommand claude, ILogger<ClaudeCliGateway> logger)
    : IAiGateway, IDisposable
{
    // At most two claude processes at once: every call spends the author's subscription, which is shared with their work.
    private readonly SemaphoreSlim _gate = new(2);
    private readonly AiOptions _ai = options.Value.Ai;
    // Looked up on the first call, not at start: a missing command must fail the call (502), not the start of the service.
    // A replay instance never resolves this gateway (AiSetup).
    private readonly Lazy<string?> _command = new(() => claude.Find(options.Value.Ai.Command));

    /// <inheritdoc />
    /// <exception cref="AiUnavailableException">There is no <c>claude</c> command, it failed or printed an error.</exception>
    /// <exception cref="AiTimeoutException">The command ran past <c>Atlas:Ai:TimeoutSeconds</c>.</exception>
    public async Task<AiReply> AskAsync(AiRequest request, CancellationToken ct)
    {
        if (_command.Value is not { } command)
        {
            throw new AiUnavailableException(
                "Команда claude не найдена: задайте путь в настройке Atlas:Ai:Command.");
        }

        // The wait is cancellable: a call queued behind two others leaves the queue when the application stops.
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

    /// <summary>Releases the semaphore that limits parallel calls.</summary>
    public void Dispose() => _gate.Dispose();

    // One process per call. Prompt through stdin, not an argument: a long question must not hit the command line limit.
    private async Task<AiReply> RunAsync(string command, AiRequest request, CancellationToken ct)
    {
        long started = Stopwatch.GetTimestamp();
        using var process = Process.Start(StartInfo(command, request));
        if (process is null)
        {
            throw new AiUnavailableException("Не удалось запустить команду claude.");
        }

        await process.StandardInput.WriteAsync(request.Prompt.AsMemory(), ct);
        process.StandardInput.Close();
        // Both streams are read while the process runs: if one pipe fills up the process blocks and never exits.
        Task<string> stdout = process.StandardOutput.ReadToEndAsync(ct);
        Task<string> stderr = process.StandardError.ReadToEndAsync(ct);
        await WaitForExitAsync(process, ct);

        string raw = await stdout;
        int durationMs = (int)Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        LogCall(logger, request.Purpose, durationMs, process.ExitCode);
        string errors = await stderr;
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

    // Flags: no tools, no MCP, no slash commands, no saved session - the AI only writes text and cannot touch the PC or spend more than the
    // call.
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
        foreach (string argument in (string[])["-p", "--output-format", "json", "--tools", "", "--strict-mcp-config",
                     "--disable-slash-commands", "--no-session-persistence", "--system-prompt", request.System, "--model", _ai.Model])
        {
            start.ArgumentList.Add(argument);
        }
        return start;
    }

    /// <summary>Waits for the command; past the time limit it is killed and the call is <see cref="AiTimeoutException"/>.</summary>
    private async Task WaitForExitAsync(Process process, CancellationToken ct)
    {
        // Linked: the caller's token (application stopping) and the time limit both end the wait, and the two are told apart below.
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(_ai.TimeoutSeconds));
        try
        {
            await process.WaitForExitAsync(timeout.Token);
        }
        catch (OperationCanceledException)
        {
            // The whole tree: claude starts helper processes that would keep running and keep spending the subscription.
            process.Kill(entireProcessTree: true);
            // If the caller's token ended the wait, it is a cancellation, not a timeout.
            ct.ThrowIfCancellationRequested();
            throw new AiTimeoutException($"ИИ не ответил за {_ai.TimeoutSeconds} с.");
        }
    }

    /// <summary>The envelope <c>claude -p --output-format json</c> prints, read into a reply. Pure: no process, no log.</summary>
    /// <param name="raw">What the command printed on stdout.</param>
    /// <param name="model">The model that was asked for.</param>
    /// <param name="durationMs">How long the call took.</param>
    /// <exception cref="AiUnavailableException">The output is not the JSON envelope or reports an error.</exception>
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
            JsonElement root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                throw new AiUnavailableException("ИИ не ответил: команда claude завершилась с ошибкой.");
            }

            string text = root.TryGetProperty("result", out JsonElement result) && result.ValueKind == JsonValueKind.String
                ? result.GetString()!
                : "";
            if (root.TryGetProperty("is_error", out JsonElement error) && error.ValueKind == JsonValueKind.True)
            {
                throw new AiUnavailableException("ИИ не ответил: Claude Code сообщил об ошибке.");
            }

            // The command also lists a small helper model; the one asked for wrote the answer.
            string? used = root.TryGetProperty("modelUsage", out JsonElement usage) && usage.ValueKind == JsonValueKind.Object
                ? usage.EnumerateObject()
                    .Select(p => p.Name)
                    .OrderByDescending(n => n.Contains(model, StringComparison.OrdinalIgnoreCase))
                    .FirstOrDefault()
                : null;
            return new AiReply(used ?? model, text, durationMs, raw);
        }
    }

    // Output for the log is cut so one bad call cannot write a megabyte of it.
    private static string Cut(string text) => text.Length > 2000 ? text[..2000] + "…" : text;

    [LoggerMessage(Level = LogLevel.Warning, Message = "claude exit {ExitCode} gave no answer. stdout: {Stdout} stderr: {Stderr}")]
    private static partial void LogRejected(ILogger logger, int exitCode, string stdout, string stderr);

    [LoggerMessage(Level = LogLevel.Information, Message = "AI {Purpose}: {DurationMs} ms, exit {ExitCode}")]
    private static partial void LogCall(ILogger logger, string purpose, int durationMs, int exitCode);
}
