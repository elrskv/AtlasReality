using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Stars;

/// <summary>A knowledge as the sky shows it when the traveller stands on it (plan B001, "Знание").</summary>
/// <param name="Id">The knowledge number (after a merge, of the knowledge it went into).</param>
/// <param name="Name">The title.</param>
/// <param name="Origin">
/// Where the knowledge comes from: <c>wikipedia</c>, <c>author</c> for one the author made, or <c>ai</c> for one the AI named that no
/// article has (constitution, article 10: what the AI made is marked as such).
/// </param>
/// <param name="Kind">From the author's layer, otherwise from the draft; null when neither knows.</param>
/// <param name="LargeAreas">Codes of <c>draft.large_area</c>, the main one first; at most two.</param>
/// <param name="Generality">How many articles link to the knowledge.</param>
/// <param name="AreaNodes">The knowledge it belongs to as areas, the strongest first; at most four.</param>
/// <param name="ArticleStart">The start of the article; null for a knowledge without one.</param>
/// <param name="Ways">
/// A star with a card: exactly the live links of its card, no candidates. A star without a card: the live links the AI proposed for
/// it (B004), if there are any; otherwise the first candidates of its article (B001, refinement 20; B003).
/// </param>
/// <param name="FogCount">Candidates not among the ways.</param>
/// <param name="Card">The card the AI wrote; null until one is written.</param>
/// <param name="CardWriting">A card or a "more" of this knowledge is being written right now.</param>
/// <param name="CardWritingP50Seconds">The median time of writing a card, seconds with one decimal; 8 when there are too few.</param>
/// <param name="LinksWriting">Links of this knowledge are being proposed right now; never true together with <c>cardWriting</c>.</param>
/// <example>
/// {
///   "id": 12034,
///   "name": "Свет",
///   "origin": "wikipedia",
///   "kind": "natural_object",
///   "largeAreas": ["physics", "space"],
///   "generality": 18240,
///   "areaNodes": [ { "id": 3110, "name": "Оптика" } ],
///   "articleStart": "Свет — электромагнитное излучение, воспринимаемое человеческим глазом.",
///   "ways": [
///     {
///       "to": 48211, "name": "Рассеяние света", "kind": "concept", "family": null, "label": null, "claim": null, "status": null,
///       "confirmed": true
///     },
///     {
///       "to": 3110, "name": "Оптика", "kind": "concept", "family": null, "label": null, "claim": null, "status": null,
///       "confirmed": true
///     }
///   ],
///   "fogCount": 212,
///   "card": null,
///   "cardWriting": false,
///   "cardWritingP50Seconds": 8,
///   "linksWriting": false
/// }
/// </example>
public sealed record KnowledgeView(
    int Id,
    string Name,
    KnowledgeOrigin Origin,
    KnowledgeKind? Kind,
    IReadOnlyList<string> LargeAreas,
    int Generality,
    IReadOnlyList<AreaNodeView> AreaNodes,
    string? ArticleStart,
    IReadOnlyList<Way> Ways,
    int FogCount,
    CardView? Card,
    bool CardWriting,
    double CardWritingP50Seconds,
    bool LinksWriting);
