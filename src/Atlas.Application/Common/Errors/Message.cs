using System.Globalization;

namespace Atlas.Application.Common.Errors;

/// <summary>
/// A message of the service before it has a language: the key of a resource and the arguments to put into its text (ADR 0009).
/// It is made only by a typed key (<see cref="MessageKey0.With"/> and its siblings), so a message cannot be built from a string of
/// English or Russian text. The text is chosen where the language of the request is known.
/// </summary>
public sealed class Message
{
    internal Message(string key, params object?[] arguments)
    {
        Key = key;
        Arguments = arguments;
    }

    /// <summary>The key of the entry in the resources.</summary>
    public string Key { get; }

    /// <summary>The values for <c>{0}</c>, <c>{1}</c> of the text, in the order of the placeholders.</summary>
    public IReadOnlyList<object?> Arguments { get; }

    /// <summary>The key and the arguments, in English: a text for a developer and the log, not for the client.</summary>
    public override string ToString()
    {
        return Arguments.Count == 0
            ? Key
            : $"{Key}({string.Join(", ", Arguments.Select(a => Convert.ToString(a, CultureInfo.InvariantCulture)))})";
    }
}
