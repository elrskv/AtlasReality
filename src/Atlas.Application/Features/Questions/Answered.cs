using Atlas.Application.Common.Ai;
using Atlas.Domain.Reconciling;

namespace Atlas.Application.Features.Questions;

/// <summary>What the AI answered and what its names resolved to, before anything is written.</summary>
/// <param name="Reply">The AI call: model, text and duration.</param>
/// <param name="Route">The text parsed into answer, route and next questions.</param>
/// <param name="Resolutions">One per route step, in order.</param>
/// <param name="Titles">Titles of the knowledge that already exist, by id.</param>
internal sealed record Answered(
    AiReply Reply, RouteAnswer Route, IReadOnlyList<Resolution> Resolutions, IReadOnlyDictionary<int, string> Titles);
