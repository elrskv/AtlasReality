namespace Atlas.Application.Features.Sky;

/// <summary>Reads the stars of the sky for <see cref="GetSky"/>.</summary>
public interface ISkyReader
{
    /// <summary>Stars of the routes of asked questions and the visited ones, each once, by number.</summary>
    Task<IReadOnlyList<StarInfo>> ReadStarsAsync(CancellationToken ct);
}
