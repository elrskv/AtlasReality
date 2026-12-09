namespace Atlas.Service.Features.Stars;

/// <summary>The card the AI wrote: the current description and the links it chose.</summary>
public sealed record CardView(string Description, IReadOnlyList<Way> Links);
