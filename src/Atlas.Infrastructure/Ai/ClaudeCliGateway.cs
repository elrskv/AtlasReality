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
            throw new AiUnavailableException(MessageKey.AiCommandMissing.With());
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
            throw new AiUnavailableException(MessageKey.AiCommandNotStarted.With());
        }

        // Whatever ends the call early - the token, a failed write, a failed read - the process must not outlive it: claude keeps
        // spending the subscription. The registration also ends a write that is blocked because the process does not read its input:
        // the write cannot be cancelled, but killing the process breaks the pipe.
        using CancellationTokenRegistration killOnCancel = ct.Register(static state => Kill((Process)state!), process);
        try
        {
            await WriteAsync(process, request.Prompt, ct);
            // Both streams are read while the process runs: if one pipe fills up the process blocks and never exits.
            Task<string> stdout = process.StandardOutput.ReadToEndAsync(ct);
            Task<string> stderr = process.StandardError.ReadToEndAsync(ct);
            await WaitForExitAsync(process, ct);

            string raw = await stdout;
            int durationMs = (int)Stopwatch.GetElapsedTime(started).TotalMilliseconds;
            return Answer(raw, await stderr, request.Purpose, durationMs, process.ExitCode);
        }
        catch
        {
            Kill(process);
            throw;
        }
    }

    // Reads what the process printed and tells the log of the call: the length of the answer only, never its content.
    private AiReply Answer(string raw, string errors, string purpose, int durationMs, int exitCode)
    {
        try
        {
            AiReply reply = Parse(raw, _ai.Model, durationMs);
            LogCall(logger, purpose, durationMs, exitCode, reply.Text.Length);
            return reply;
        }
        catch (AiUnavailableException)
        {
            // What the process printed is for the log, not for the client.
            LogCall(logger, purpose, durationMs, exitCode, 0);
            LogRejected(logger, exitCode, Cut(raw), Cut(errors));
            throw;
        }
    }

    // The prompt goes in and the pipe is closed. A write that fails because the call was cancelled (the process was killed under it)
    // is the cancellation, not a failure of the pipe.
    private static async Task WriteAsync(Process process, string prompt, CancellationToken ct)
    {
        try
        {
            await process.StandardInput.WriteAsync(prompt.AsMemory(), ct);
            process.StandardInput.Close();
        }
        catch (IOException) when (ct.IsCancellationRequested)
        {
            ct.ThrowIfCancellationRequested();
        }
    }

    // The whole tree: claude starts helper processes that would keep running and keep spending the subscription.
    private static void Kill(Process process)
    {
        try
        {
            process.Kill(entireProcessTree: true);
        }
        catch (InvalidOperationException)
        {
            // Already gone.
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
            Kill(process);
            // If the caller's token ended the wait, it is a cancellation, not a timeout.
            ct.ThrowIfCancellationRequested();
            throw new AiTimeoutException();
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
            throw new AiUnavailableException(MessageKey.AiCommandFailed.With());
        }

        using (document)
        {
            JsonElement root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                throw new AiUnavailableException(MessageKey.AiCommandFailed.With());
            }

            string text = root.TryGetProperty("result", out JsonElement result) && result.ValueKind == JsonValueKind.String
                ? result.GetString()!
                : "";
            if (root.TryGetProperty("is_error", out JsonElement error) && error.ValueKind == JsonValueKind.True)
            {
                throw new AiUnavailableException(MessageKey.AiReportedError.With());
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

    [LoggerMessage(Level = LogLevel.Information, Message = "AI {Purpose}: {DurationMs} ms, exit {ExitCode}, {Chars} chars")]
    private static partial void LogCall(ILogger logger, string purpose, int durationMs, int exitCode, int chars);
}
