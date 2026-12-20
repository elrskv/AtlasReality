using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// The answer of a write (<c>POST .../card</c>, <c>.../card/more</c>, <c>.../links</c>): what <see cref="KnowledgeView"/> shows, plus
/// <c>dry</c>. The type stands apart from <see cref="KnowledgeView"/> so that <c>to</c> may be empty here and nowhere else (plan B003,
/// "Адреса").
/// </summary>
/// <param name="Id">The knowledge number.</param>
/// <param name="Name">The title.</param>
/// <param name="Origin">Where the knowledge comes from: <c>wikipedia</c>, <c>author</c> or <c>ai</c>.</param>
/// <param name="Kind">The kind; null when unknown.</param>
/// <param name="LargeAreas">Codes of the large areas, the main one first; at most two.</param>
/// <param name="Generality">How many articles link to the knowledge.</param>
/// <param name="AreaNodes">The knowledge it belongs to as areas; at most four.</param>
/// <param name="ArticleStart">The start of the article; null for a knowledge without one.</param>
/// <param name="Ways">The links of the card.</param>
/// <param name="FogCount">Candidates not among the ways.</param>
/// <param name="Card">The card; null when none was written.</param>
/// <param name="CardWriting">Always false here: the write that gave this answer is over.</param>
/// <param name="CardWritingP50Seconds">The median time of writing a card, seconds with one decimal.</param>
/// <param name="LinksWriting">Always false here: no proposal of links is the answer of a write.</param>
/// <param name="Dry">True for a trial run: nothing of this was saved.</param>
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
///       "to": 3110, "name": "Оптика", "kind": "concept", "family": "application", "label": "изучается в",
///       "claim": "Свет изучает оптика.", "status": "established", "confirmed": true
///     }
///   ],
///   "fogCount": 212,
///   "card": {
///     "description": "Свет — излучение, которое видит глаз. Изучает его Оптика.",
///     "verification": "ai_created",
///     "links": [
///       {
///         "to": 3110, "name": "Оптика", "kind": "concept", "family": "application", "label": "изучается в",
///         "claim": "Свет изучает оптика.", "status": "established", "confirmed": true
///       }
///     ],
///     "check": "pending",
///     "extended": false,
///     "corrections": [],
///     "mentions": [ { "start": 50, "length": 6, "to": 3110 } ]
///   },
///   "cardWriting": false,
///   "cardWritingP50Seconds": 8,
///   "linksWriting": false,
///   "dry": false
/// }
/// </example>
public sealed record WrittenKnowledgeView(
    int Id,
    string Name,
    KnowledgeOrigin Origin,
    KnowledgeKind? Kind,
    IReadOnlyList<string> LargeAreas,
    int Generality,
    IReadOnlyList<AreaNodeView> AreaNodes,
    string? ArticleStart,
    IReadOnlyList<WrittenWay> Ways,
    int FogCount,
    WrittenCardView? Card,
    bool CardWriting,
    double CardWritingP50Seconds,
    bool LinksWriting,
    bool Dry);
