using System.Text.Json;
using Atlas.Application.Common.Errors;

namespace Atlas.Application.Common.Ai;

/// <summary>
/// Strict reading of the AI's answer to a question: it is untrusted input (backend standard, section 8). Anything off the
/// form is <see cref="AiBadAnswerException"/>, never a crash. Only a code fence or stray words around the object are forgiven.
/// </summary>
internal static class RouteAnswerParser
{
    public const int MaxSteps = 10;
    private const int MaxText = 4000;
    private const int MaxName = 300;

    public static RouteAnswer Parse(string text)
    {
        int start = text.IndexOf('{', StringComparison.Ordinal), end = text.LastIndexOf('}');
        if (start < 0 || end <= start)
        {
            throw Bad("в нём нет объекта JSON");
        }

        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(text.AsMemory(start, end - start + 1));
        }
        catch (JsonException e)
        {
            throw Bad("это не JSON: " + e.Message);
        }

        using (document)
        {
            var root = document.RootElement;
            if (Text(root, "answer", MaxText) is not { } answer)
            {
                throw Bad("нет ответа (answer)");
            }
            return new RouteAnswer(answer, ReadRoute(root), ReadNext(root));
        }
    }

    private static List<RouteAnswerStep> ReadRoute(JsonElement root)
    {
        if (!root.TryGetProperty("route", out var route) || route.ValueKind != JsonValueKind.Array)
        {
            throw Bad("нет маршрута (route)");
        }

        var steps = new List<RouteAnswerStep>();
        foreach (var step in route.EnumerateArray())
        {
            if (step.ValueKind != JsonValueKind.Object || Text(step, "name", MaxName) is not { } name)
            {
                throw Bad($"у шага {steps.Count + 1} маршрута нет названия (name)");
            }
            steps.Add(new RouteAnswerStep(name, Text(step, "why", MaxText) ?? ""));
        }
        if (steps.Count is 0 or > MaxSteps)
        {
            throw Bad($"в маршруте {steps.Count} шагов, нужно от 1 до {MaxSteps}");
        }
        return steps;
    }

    private static List<string> ReadNext(JsonElement root)
    {
        if (!root.TryGetProperty("next", out var next) || next.ValueKind != JsonValueKind.Array)
        {
            throw Bad("нет следующих вопросов (next)");
        }

        var questions = next.EnumerateArray()
            .Select(q => q.ValueKind == JsonValueKind.String ? q.GetString()!.Trim() : "")
            .ToList();
        if (questions.Count != 3 || questions.Any(q => q.Length is 0 or > MaxText))
        {
            throw Bad("следующих вопросов должно быть ровно три, непустых");
        }
        return questions;
    }

    private static string? Text(JsonElement element, string property, int max) =>
        element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String
        && value.GetString()!.Trim() is { Length: > 0 } text && text.Length <= max
            ? text
            : null;

    private static AiBadAnswerException Bad(string why) => new("ИИ ответил не по форме: " + why + ".");
}
