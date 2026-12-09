namespace Atlas.Infrastructure.Readers;

/// <summary>A star as the query reads it; the kinds are codes, the author's layer first.</summary>
/// <param name="Id">The knowledge number.</param>
/// <param name="Title">Its title.</param>
/// <param name="Kind">Kind code from the author's layer; null when none.</param>
/// <param name="DraftKind">Kind code from the draft; null when none.</param>
/// <param name="LargeArea">Code of the main large area; null when unknown.</param>
/// <param name="Generality">How many articles link to the knowledge.</param>
/// <param name="Visited">True when the author has entered the star.</param>
internal sealed record StarRow(int Id, string Title, string? Kind, string? DraftKind, string? LargeArea, int Generality, bool Visited);
