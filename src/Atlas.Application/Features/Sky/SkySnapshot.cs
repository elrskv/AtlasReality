namespace Atlas.Application.Features.Sky;

/// <summary>
/// Everything the sky draws on entry: constellations of asked questions, their stars and the visited ones, where the traveller stands.
/// </summary>
/// <param name="Constellations">By the time of the question, oldest first: the last one is the question asked last.</param>
/// <param name="Stars">Stars of the routes and the visited ones, each once, by number.</param>
/// <param name="StandingAt">The star the traveller stands on; null before the first flight of the session.</param>
/// <example>
/// {
///   "constellations": [ { "questionId": 7, "question": "Почему небо голубое?", "steps": [12034, 48211, 9102] } ],
///   "stars": [
///     { "id": 12034, "name": "Свет", "kind": "natural_object", "largeArea": "physics", "generality": 18240, "visited": true },
///     { "id": 48211, "name": "Рассеяние света", "kind": "concept", "largeArea": "physics", "generality": 310, "visited": false },
///     { "id": 9102, "name": "Атмосфера Земли", "kind": "natural_object", "largeArea": "earth", "generality": 5120, "visited": false }
///   ],
///   "standingAt": 12034
/// }
/// </example>
public sealed record SkySnapshot(IReadOnlyList<ConstellationInfo> Constellations, IReadOnlyList<StarInfo> Stars, int? StandingAt);
