namespace Atlas.Infrastructure.Readers;

/// <summary>A cleaned name and its <c>atlas.norm</c>.</summary>
/// <param name="Name">The cleaned name.</param>
/// <param name="Norm">Its <c>atlas.norm</c>.</param>
internal sealed record NameNorm(string Name, string Norm);
