using System.Text.Json;

namespace Atlas.Application.Features.Travel;

/// <summary>
/// The trail in the ASP.NET Core session (decision §52): a stack of knowledge ids, the top is where the traveller stands.
/// A dry run does not touch it: only the database transaction is rolled back (plan B001, "След").
/// </summary>
internal sealed class TrailStore(IHttpContextAccessor http) : ITrailStore
{
    /// <summary>Older steps fall off the bottom: the trail of one sitting, not a history.</summary>
    public const int MaxLength = 500;

    private const string Key = "trail";

    private ISession Session => http.HttpContext?.Session ?? throw new InvalidOperationException("The trail is read only within a request.");

    /// <inheritdoc />
    public async Task<List<int>> LoadAsync(CancellationToken ct)
    {
        await Session.LoadAsync(ct);
        return Session.Get(Key) is { } bytes ? JsonSerializer.Deserialize<List<int>>(bytes) ?? [] : [];
    }

    /// <inheritdoc />
    public async Task SaveAsync(List<int> trail, CancellationToken ct)
    {
        if (trail.Count > MaxLength)
            trail.RemoveRange(0, trail.Count - MaxLength);
        Session.Set(Key, JsonSerializer.SerializeToUtf8Bytes(trail));
        await Session.CommitAsync(ct);
    }

    /// <summary>Pure: the two top steps of a trail as the client sees them.</summary>
    public static TrailView View(IReadOnlyList<int> trail) => new(
        trail.Count > 0 ? trail[^1] : null,
        trail.Count > 1 ? trail[^2] : null);
}
