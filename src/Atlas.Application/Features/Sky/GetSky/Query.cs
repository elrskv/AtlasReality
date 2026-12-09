using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Sky.GetSky;

/// <summary>Scenario 5: the whole sky at once (plan B001, "Небо"). No parameters.</summary>
internal sealed record Query : IQuery<SkySnapshot>;
