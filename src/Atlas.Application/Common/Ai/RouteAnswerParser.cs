using System.Text.Json;
using Atlas.Application.Common.Errors;

namespace Atlas.Application.Common.Ai;

/// <summary>
/// Strict reading of the AI's answer to a question: it is untrusted input (backend standard, section 8). Anything off the
/// form is <see cref="AiBadAnswerException"/>, never a crash. Only a code fence or stray words around the object are forgiven.
/// </summary>
internal static class RouteAnswerParser
{
    /// <summary>Most steps a route may have; more is treated as a bad answer, not trimmed.</summary>
    public const int MaxSteps = 10;
    private const int MaxText = 4000;
    private const int MaxName = 300;

    /// <summary>Reads the text the AI returned into an answer, a route and three follow-up questions.</summary>
    /// <param name="text">What the model wrote; may carry a code fence or words around the JSON object.</param>
    /// <exception cref="AiBadAnswerException">The text does not have the required form.</exception>
    public static RouteAnswer Parse(string text)
    {
        // Take everything from the first { to the last }: this forgives a code fence or a sentence around the object (see the summary).
        int start = text.IndexOf('{', StringComparison.Ordinal), end = text.LastIndexOf('}');
        if (start < 0 || end <= start)
        {
            throw Bad(MessageKey.AiNoJsonObject.With());
        }

        // JsonDocument is disposed by the using below; the parse itself is outside it because the catch must wrap only parsing.
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(text.AsMemory(start, end - start + 1));
        }
        catch (JsonException e)
        {
            throw Bad(MessageKey.AiNotJson.With(), e);
        }

        using (document)
        {
            JsonElement root = document.RootElement;
            if (Text(root, "answer", MaxText) is not { } answer)
            {
                throw Bad(MessageKey.AiNoAnswer.With());
            }
            return new RouteAnswer(answer, ReadRoute(root), ReadNext(root));
        }
    }

    private static List<RouteAnswerStep> ReadRoute(JsonElement root)
    {
        if (!root.TryGetProperty("route", out JsonElement route) || route.ValueKind != JsonValueKind.Array)
        {
            throw Bad(MessageKey.AiNoRoute.With());
        }

        var steps = new List<RouteAnswerStep>();
        foreach (JsonElement step in route.EnumerateArray())
        {
            if (step.ValueKind != JsonValueKind.Object || Text(step, "name", MaxName) is not { } name)
            {
                throw Bad(MessageKey.AiStepWithoutName.With(steps.Count + 1));
            }
            steps.Add(new RouteAnswerStep(name, Text(step, "why", MaxText) ?? ""));
        }
        if (steps.Count is 0 or > MaxSteps)
        {
            throw Bad(MessageKey.AiStepCount.With(steps.Count, MaxSteps));
        }
        return steps;
    }

    private static List<string> ReadNext(JsonElement root)
    {
        if (!root.TryGetProperty("next", out JsonElement next) || next.ValueKind != JsonValueKind.Array)
        {
            throw Bad(MessageKey.AiNoNext.With());
        }

        // Exactly three: the prompt asks for exactly three (RoutePrompt); fewer or more means the AI did not follow the form.
        var questions = next.EnumerateArray()
            .Select(q => q.ValueKind == JsonValueKind.String ? q.GetString()!.Trim() : "")
            .ToList();
        if (questions.Count != 3 || questions.Any(q => q.Length is 0 or > MaxText))
        {
            throw Bad(MessageKey.AiNextCount.With());
        }
        return questions;
    }

    // A string property, trimmed; null when absent, not a string, empty or over the limit (the caller decides what that means).
    private static string? Text(JsonElement element, string property, int max)
    {
        return element.TryGetProperty(property, out JsonElement value) && value.ValueKind == JsonValueKind.String
            && value.GetString()!.Trim() is { Length: > 0 } text && text.Length <= max
            ? text
            : null;
    }

    // The message is a key (ADR 0009): its Russian text reaches the client as the detail of the 502 problem. The inner exception, if any,
    // keeps the English text of the parser for the log only.
    private static AiBadAnswerException Bad(Message why, Exception? inner = null) => new(why, inner);
}
