namespace Atlas.Application.Common.Ai;

/// <summary>What the AI wrote, and what is stored about the call in <c>atlas.generation</c>.</summary>
/// <param name="Text">The model's text; parsed by the caller.</param>
/// <param name="Raw">The whole reply of the command as JSON, kept for debugging.</param>
public sealed record AiReply(string Model, string Text, int DurationMs, string Raw);
