namespace Atlas.Application.Features.Stars;

/// <summary>A knowledge that is an area of another (<c>draft.area_tie</c>).</summary>
/// <param name="Id">The knowledge number of the area.</param>
/// <param name="Name">Its title.</param>
public sealed record AreaNodeView(int Id, string Name);
