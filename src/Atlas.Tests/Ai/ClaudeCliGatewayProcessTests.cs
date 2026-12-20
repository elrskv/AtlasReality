using System.Diagnostics;
using Atlas.Application.Common.Ai;
using Atlas.Infrastructure.Ai;
using Atlas.Infrastructure.Settings;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Ai;

/// <summary>
/// The gateway with a real child process: a command script in the temp folder that never reads its input and never answers. Windows
/// only (a <c>.cmd</c> script): the service runs on the author's PC.
/// </summary>
public sealed class ClaudeCliGatewayProcessTests : IDisposable
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly string _folder = Path.Combine(Path.GetTempPath(), "atlas-tests-cli-" + Guid.NewGuid().ToString("N"));

    public ClaudeCliGatewayProcessTests() => Directory.CreateDirectory(_folder);

    [Fact]
    public async Task A_call_cancelled_while_its_prompt_is_still_being_written_ends_and_kills_the_process()
    {
        Assert.SkipUnless(OperatingSystem.IsWindows(), "the fake command is a .cmd script");
        string marker = Path.Combine(_folder, "pid.txt");
        string script = Path.Combine(_folder, "claude.cmd");
        // The child writes its own number and sleeps without reading its input: the write of a big prompt blocks on a full pipe.
        await File.WriteAllTextAsync(
            script,
            $"@echo off\r\npowershell -NoProfile -Command \"$PID | Set-Content -LiteralPath '{marker}'; Start-Sleep 120\"\r\n", Ct);
        var ai = new AiOptions { Command = script, Model = "sonnet", TimeoutSeconds = 120 };
        IOptions<AtlasOptions> options = Options.Create(new AtlasOptions { Ai = ai });
        using var gateway = new ClaudeCliGateway(options, new FixedCommand(script), NullLogger<ClaudeCliGateway>.Instance);
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        int pid = 0;
        try
        {
            Task<AiReply> call = gateway.AskAsync(new AiRequest("test", "v1", "s", new string('x', 16_000_000), "k"), cancel.Token);
            pid = await ReadPidAsync(marker);
            Assert.False(call.IsCompleted, "the call ended before it was cancelled");

            await cancel.CancelAsync();

            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => call.WaitAsync(TimeSpan.FromSeconds(20), Ct));
            Assert.True(await ExitedAsync(pid), "the claude process is still running after the call was cancelled");
        }
        finally
        {
            Stop(pid);
        }
    }

    // Spec B004, criterion 11, finding 8: the line of the log carries the length of the answer, and nothing of what the answer says.
    [Fact]
    public async Task The_line_of_a_call_in_the_log_carries_the_length_of_the_answer_and_not_its_content()
    {
        Assert.SkipUnless(OperatingSystem.IsWindows(), "the fake command is a .cmd script");
        string script = Path.Combine(_folder, "claude.cmd");
        await File.WriteAllTextAsync(
            script, "@echo off\r\necho {\"is_error\":false,\"result\":\"SECRETANSWER\",\"modelUsage\":{}}\r\n", Ct);
        var logs = new CapturingLogProvider();
        using ILoggerFactory loggers = LoggerFactory.Create(builder => builder.AddProvider(logs));
        IOptions<AtlasOptions> options = Options.Create(
            new AtlasOptions { Ai = new AiOptions { Command = script, Model = "sonnet", TimeoutSeconds = 60 } });
        using var gateway = new ClaudeCliGateway(options, new FixedCommand(script), loggers.CreateLogger<ClaudeCliGateway>());

        AiReply reply = await gateway.AskAsync(new AiRequest("links", "v1", "s", "prompt", "k"), Ct);

        Assert.Equal("SECRETANSWER", reply.Text);
        string line = Assert.Single(logs.Snapshot(), l => l.StartsWith("AI links:", StringComparison.Ordinal));
        Assert.Matches(@"^AI links: \d+ ms, exit 0, 12 chars$", line);
        Assert.DoesNotContain("SECRET", string.Concat(logs.Snapshot()), StringComparison.Ordinal);
    }

    public void Dispose()
    {
        if (Directory.Exists(_folder))
        {
            try
            {
                Directory.Delete(_folder, recursive: true);
            }
            catch (IOException)
            {
                // The script may still be held by a process that is going away; the temp folder is cleaned later.
            }
        }
    }

    private static async Task<int> ReadPidAsync(string marker)
    {
        for (int i = 0; i < 600; i++)
        {
            if (File.Exists(marker))
            {
                try
                {
                    if (int.TryParse((await File.ReadAllTextAsync(marker, Ct)).Trim(), out int pid))
                    {
                        return pid;
                    }
                }
                catch (IOException)
                {
                    // Being written right now: look again.
                }
            }

            await Task.Delay(50, Ct);
        }

        throw new Xunit.Sdk.XunitException("the fake command did not start");
    }

    private static async Task<bool> ExitedAsync(int pid)
    {
        for (int i = 0; i < 100; i++)
        {
            if (!Alive(pid))
            {
                return true;
            }

            await Task.Delay(100, Ct);
        }

        return false;
    }

    private static bool Alive(int pid)
    {
        try
        {
            using var process = Process.GetProcessById(pid);
            return !process.HasExited;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    private static void Stop(int pid)
    {
        if (pid != 0 && Alive(pid))
        {
            using var process = Process.GetProcessById(pid);
            process.Kill(entireProcessTree: true);
        }
    }

    private sealed class FixedCommand(string path) : IClaudeCommand
    {
        public string? Find(string? configured) => path;
    }
}
