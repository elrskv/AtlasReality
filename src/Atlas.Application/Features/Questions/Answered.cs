using Atlas.Service.Ai;
using Atlas.Service.Domain.Reconciling;

namespace Atlas.Service.Features.Questions;

/// <summary>What the AI answered and what its names resolved to, before anything is written.</summary>
/// <param name="Titles">Titles of the knowledge that already exist, by id.</param>
internal sealed record Answered(AiReply Reply, RouteAnswer Route, IReadOnlyList<Resolution> Resolutions, IReadOnlyDictionary<int, string> Titles);
