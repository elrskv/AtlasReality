namespace Atlas.Application.Common.Ai;

/// <summary>One call to the AI.</summary>
/// <param name="Purpose">What the call is for, as in <c>atlas.generation.purpose</c>; replay files are looked up by it.</param>
/// <param name="PromptVersion">Version of the prompt text; stored with the answer so it can be traced to the wording.</param>
/// <param name="System">The system prompt.</param>
/// <param name="Prompt">The user part of the prompt.</param>
/// <param name="ReplayKey">What a recorded answer is chosen by: the text of the question.</param>
public sealed record AiRequest(string Purpose, string PromptVersion, string System, string Prompt, string ReplayKey);
