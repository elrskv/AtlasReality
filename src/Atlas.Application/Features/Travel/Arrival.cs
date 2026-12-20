using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Travel;

/// <summary>The answer to a flight or a step back: the trail after it and the knowledge arrived at.</summary>
/// <param name="Trail">Where the traveller stands now and where they came from.</param>
/// <param name="Knowledge">The knowledge arrived at.</param>
/// <param name="FirstVisit">True when this flight is the first entry into the knowledge: the visit row was written now.</param>
/// <example>
/// {
///   "trail": { "standingAt": 12034, "cameFrom": null },
///   "knowledge": {
///     "id": 12034,
///     "name": "Свет",
///     "origin": "wikipedia",
///     "kind": "natural_object",
///     "largeAreas": ["physics", "space"],
///     "generality": 18240,
///     "areaNodes": [ { "id": 3110, "name": "Оптика" } ],
///     "articleStart": "Свет — электромагнитное излучение, воспринимаемое человеческим глазом.",
///     "ways": [
///       {
///         "to": 48211, "name": "Рассеяние света", "kind": "concept", "family": null, "label": null, "claim": null, "status": null,
///         "confirmed": true
///       }
///     ],
///     "fogCount": 212,
///     "card": null,
///     "cardWriting": false,
///     "cardWritingP50Seconds": 8,
///     "linksWriting": false
///   },
///   "firstVisit": false
/// }
/// </example>
public sealed record Arrival(TrailView Trail, KnowledgeView Knowledge, bool FirstVisit);
