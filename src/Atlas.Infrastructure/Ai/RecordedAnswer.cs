namespace Atlas.Infrastructure.Ai;

/// <summary>One answer of a replay file: what the model wrote and how long it takes.</summary>
/// <param name="Text">The text of the answer (a string, or a JSON object as text).</param>
/// <param name="DelayMs">The delay before the answer comes, imitating the seconds a real call takes.</param>
internal sealed record RecordedAnswer(string Text, int DelayMs);
