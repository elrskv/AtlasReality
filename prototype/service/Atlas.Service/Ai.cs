using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace Atlas.Service;

public sealed record AiAnswer(string Model, string Text, int DurationMs, string Raw);

public sealed class AiException(string message) : Exception(message);

/// <summary>
/// One AI call. Mode "cli": Claude Code without a dialogue on the author's subscription (probe 001).
/// Mode "replay": the answer is read from a file, to test the rest of the service without the CLI.
/// </summary>
public sealed class Ai(IConfiguration cfg, IHostEnvironment env, ILogger<Ai> log)
{
    private readonly IConfigurationSection _s = cfg.GetSection("Atlas:Ai");

    public string Mode => _s["Mode"] ?? "cli";
    public string Model => _s["Model"] ?? "sonnet";
    public string Command => _s["Command"] ?? "claude";

    public async Task<AiAnswer> Run(string purpose, string system, string prompt, CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        if (Mode == "replay")
        {
            var file = Path.GetFullPath(Path.Combine(env.ContentRootPath, _s["ReplayDir"] ?? ".", purpose + ".json"));
            var text = await File.ReadAllTextAsync(file, ct);
            return new AiAnswer("replay", text, (int)sw.ElapsedMilliseconds, JsonSerializer.Serialize(new { replay = Path.GetFileName(file) }));
        }

        var psi = new ProcessStartInfo(Command)
        {
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false), StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
            UseShellExecute = false, CreateNoWindow = true,
            // not the repository: its CLAUDE.md must not leak into the prompt
            WorkingDirectory = Path.GetTempPath(),
        };
        foreach (var a in new[] { "-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--disable-slash-commands",
                     "--no-session-persistence", "--system-prompt", system, "--model", Model })
            psi.ArgumentList.Add(a);

        Process p;
        try { p = Process.Start(psi)!; }
        catch (Exception e) { throw new AiException($"Cannot start '{Command}': {e.Message}"); }
        using (p)
        {
            await p.StandardInput.WriteAsync(prompt.AsMemory(), ct);
            p.StandardInput.Close();
            var stdout = p.StandardOutput.ReadToEndAsync(ct);
            var stderr = p.StandardError.ReadToEndAsync(ct);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(int.Parse(_s["TimeoutSeconds"] ?? "180")));
            try { await p.WaitForExitAsync(timeout.Token); }
            catch (OperationCanceledException) { try { p.Kill(true); } catch { /* already gone */ } throw new AiException("The AI call timed out"); }

            var raw = await stdout;
            log.LogInformation("AI {Purpose}: {Ms} ms, exit {Code}", purpose, sw.ElapsedMilliseconds, p.ExitCode);
            JsonDocument doc;
            try { doc = JsonDocument.Parse(raw); }
            catch (JsonException) { throw new AiException($"Claude Code returned no JSON (exit {p.ExitCode}): {Cut(raw + await stderr)}"); }
            using (doc)
            {
                var root = doc.RootElement;
                var text = root.TryGetProperty("result", out var r) ? r.GetString() ?? "" : "";
                if (root.TryGetProperty("is_error", out var err) && err.ValueKind == JsonValueKind.True) throw new AiException("Claude Code: " + text);
                var model = root.TryGetProperty("modelUsage", out var mu) && mu.ValueKind == JsonValueKind.Object
                    ? string.Join(",", mu.EnumerateObject().Select(x => x.Name)) : "";
                return new AiAnswer(model.Length > 0 ? model : Model, text, (int)sw.ElapsedMilliseconds, raw);
            }
        }
    }

    /// <summary>The JSON object inside the model's text: tolerates code fences and stray words around it.</summary>
    public static JsonElement Json(string text)
    {
        int a = text.IndexOf('{'), b = text.LastIndexOf('}');
        if (a < 0 || b <= a) throw new AiException("The AI answer has no JSON object: " + Cut(text));
        try { return JsonDocument.Parse(text[a..(b + 1)]).RootElement.Clone(); }
        catch (JsonException e) { throw new AiException("The AI answer is not valid JSON: " + e.Message); }
    }

    private static string Cut(string s) => s.Length > 400 ? s[..400] + "…" : s;
}
