namespace Atlas.Application.Features.Travel.FlyTo;

/// <summary>Body of <c>POST /api/trail/flights</c>.</summary>
/// <param name="To">The knowledge number to fly to.</param>
internal sealed record Request(int To);
