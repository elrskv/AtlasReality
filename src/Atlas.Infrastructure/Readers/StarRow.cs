namespace Atlas.Infrastructure.Readers;

/// <summary>A star as the query reads it; the kinds are codes, the author's layer first.</summary>
internal sealed record StarRow(int Id, string Title, string? Kind, string? DraftKind, string? LargeArea, int Generality, bool Visited);
