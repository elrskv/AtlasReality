using System.Text.Json;

namespace Atlas.Infrastructure.Ai;

/// <summary>
/// One replay file. It holds either <c>text</c> (and <c>delayMs</c>) - one answer for every call - or <c>answers</c>, a sequence: the
/// n-th call gets the n-th answer, and the last one repeats. <c>version</c> (<c>card</c>, <c>more</c>) limits the file to one scenario
/// of a purpose; a file without it answers both.
/// </summary>
/// <param name="File">The name of the file, written to the log.</param>
/// <param name="Key">What the file answers: the replay key of the request, or <c>*</c> for any.</param>
/// <param name="Version">The scenario the file is for; null when it answers every scenario.</param>
/// <param name="Answers">The answers in order; one entry for a file with <c>text</c>.</param>
internal sealed record Recorded(string File, string Key, string? Version, IReadOnlyList<RecordedAnswer> Answers)
{
    public static Recorded Read(string path)
    {
        using var document = JsonDocument.Parse(System.IO.File.ReadAllText(path));
        JsonElement root = document.RootElement;
        string name = Path.GetFileName(path);
        string key = root.GetProperty("key").GetString() ?? "*";
        string? version = root.TryGetProperty("version", out JsonElement v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        if (root.TryGetProperty("answers", out JsonElement list))
        {
            RecordedAnswer[] answers = [.. list.EnumerateArray().Select(ReadAnswer)];
            if (answers.Length == 0)
            {
                throw new InvalidDataException($"The replay file {name} has an empty answers list.");
            }

            return new Recorded(name, key, version, answers);
        }

        return new Recorded(name, key, version, [ReadAnswer(root)]);
    }

    private static RecordedAnswer ReadAnswer(JsonElement element)
    {
        JsonElement text = element.GetProperty("text");
        return new RecordedAnswer(
            text.ValueKind == JsonValueKind.String ? text.GetString()! : text.GetRawText(),
            element.TryGetProperty("delayMs", out JsonElement delay) ? delay.GetInt32() : 0);
    }
}
