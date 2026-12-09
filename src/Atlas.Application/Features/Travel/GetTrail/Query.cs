using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Travel.GetTrail;

/// <summary>Where the traveller stands now.</summary>
internal sealed record Query : IQuery<TrailView>;
