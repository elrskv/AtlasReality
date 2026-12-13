using System.Collections.Concurrent;
using System.Text.Json;
using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Ai;

/// <summary>
/// Answers recorded in files, for tests and for instances that must not spend the subscription. A file
/// <c>&lt;purpose&gt;*.json</c> in <c>Atlas:Ai:ReplayDir</c> holds <c>{"key": "...", "text": ..., "delayMs": 0}</c>: the answer
/// for the request whose key (the title of the knowledge, or the question) matches; <c>"key": "*"</c> answers any other. <c>text</c> is
/// what the model wrote, a string or a JSON object. <c>"version": "card"</c> or <c>"more"</c> limits a file to one scenario of the
/// purpose <c>card</c>; <c>"answers": [{"text", "delayMs"}, ...]</c> instead of <c>text</c> gives one answer to each call, the last one
/// repeating. The limit <c>Atlas:Ai:TimeoutSeconds</c> holds here as it does for the real command (plan B003, "ИИ").
/// </summary>
internal sealed partial class ReplayGateway(
    IOptions<AtlasOptions> options, IHostEnvironment environment, TimeProvider time, ILogger<ReplayGateway> log) : IAiGateway
{
    // How many times each file has answered since the service started: the n-th call to a file with "answers" gets the n-th one.
    private readonly ConcurrentDictionary<string, int> _served = new(StringComparer.Ordinal);

    /// <inheritdoc />
    /// <exception cref="AiUnavailableException">The replay folder or an answer for the key is missing.</exception>
    /// <exception cref="AiTimeoutException">The answer is recorded to take longer than the limit of the call.</exception>
    public async Task<AiReply> AskAsync(AiRequest request, CancellationToken ct)
    {
        long started = time.GetTimestamp();
        string dir = Path.GetFullPath(options.Value.Ai.ReplayDir ?? "replay", environment.ContentRootPath);
        if (!Directory.Exists(dir))
        {
            throw new AiUnavailableException(MessageKey.AiReplayFolderMissing.With(dir));
        }

        // Files are read in name order so the choice among several matches does not depend on the file system.
        string[] names = [.. Directory.EnumerateFiles(dir, request.Purpose + "*.json").Order(StringComparer.Ordinal)];
        Recorded[] files = [.. names.Select(Recorded.Read)];
        Recorded chosen = Choose(files, request)
            ?? throw new AiUnavailableException(MessageKey.AiReplayMissing.With(request.ReplayKey));
        return await AnswerAsync(chosen, request, started, ct);
    }

    // The order of choice: the key and the scenario; the key, any scenario; "*" and the scenario; "*", any scenario. Within a step the
    // first file by name. The scenario is the one the request names, not its version string: a new wording keeps the files valid.
    private static Recorded? Choose(Recorded[] files, AiRequest request)
    {
        string key = request.ReplayKey.Trim();
        bool IsKey(Recorded r) => r.Key != "*" && string.Equals(r.Key.Trim(), key, StringComparison.OrdinalIgnoreCase);
        bool IsAny(Recorded r) => r.Key == "*";
        bool IsScenario(Recorded r) =>
            request.ReplayVariant is not null && string.Equals(r.Version, request.ReplayVariant, StringComparison.OrdinalIgnoreCase);
        bool IsOpen(Recorded r) => r.Version is null;
        return files.FirstOrDefault(r => IsKey(r) && IsScenario(r))
            ?? files.FirstOrDefault(r => IsKey(r) && IsOpen(r))
            ?? files.FirstOrDefault(r => IsAny(r) && IsScenario(r))
            ?? files.FirstOrDefault(r => IsAny(r) && IsOpen(r));
    }

    private async Task<AiReply> AnswerAsync(Recorded recorded, AiRequest request, long started, CancellationToken ct)
    {
        int number = _served.AddOrUpdate(recorded.File, 1, (_, n) => n + 1);
        RecordedAnswer answer = recorded.Answers[Math.Min(number, recorded.Answers.Count) - 1];
        LogAnswer(log, request.Purpose, request.ReplayKey, recorded.File, number);

        // The recorded delay imitates the seconds a real answer takes: it lets a test show that an answer outlives a client that left
        // (section 60). Past the limit of the call it is a timeout, as with the real command; the token of the caller ending the wait is
        // a cancellation, not a timeout.
        if (answer.DelayMs > 0)
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(options.Value.Ai.TimeoutSeconds), time);
            using var both = CancellationTokenSource.CreateLinkedTokenSource(ct, limit.Token);
            try
            {
                await Task.Delay(TimeSpan.FromMilliseconds(answer.DelayMs), time, both.Token);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                throw new AiTimeoutException();
            }
        }

        int durationMs = (int)time.GetElapsedTime(started).TotalMilliseconds;
        string text = SubstituteLinks(answer.Text, request.ReplayLinkIds);
        return new AiReply("replay", text, durationMs, JsonSerializer.Serialize(new { replay = recorded.File }));
    }

    // A recorded check names a link as "$1", "$2"...: the N-th live link of the knowledge in the order of the compass, as the handler of
    // the check passes them. A "$N" past the end of the list stays as it is, and the parser of the check refuses it as a foreign link.
    private static string SubstituteLinks(string text, IReadOnlyList<int>? linkIds)
    {
        if (linkIds is null || !text.Contains("\"$", StringComparison.Ordinal))
        {
            return text;
        }

        return LinkMark().Replace(text, match =>
        {
            int n = int.Parse(match.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
            return n >= 1 && n <= linkIds.Count ? linkIds[n - 1].ToString(System.Globalization.CultureInfo.InvariantCulture) : match.Value;
        });
    }

    [System.Text.RegularExpressions.GeneratedRegex("\"\\$(\\d{1,9})\"")]
    private static partial System.Text.RegularExpressions.Regex LinkMark();

    [LoggerMessage(Level = LogLevel.Information, Message = "Replay answer for {Purpose} '{Key}' from {File}, answer {Number}")]
    private static partial void LogAnswer(ILogger logger, string purpose, string key, string file, int number);
}
