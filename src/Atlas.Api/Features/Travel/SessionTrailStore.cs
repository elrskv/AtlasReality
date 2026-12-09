using System.Text.Json;
using Atlas.Application.Features.Travel;

namespace Atlas.Api.Features.Travel;

/// <summary>
/// The trail in the ASP.NET Core session (decision §52): a stack of knowledge ids, the top is where the traveller stands.
/// A dry run does not touch it: only the database transaction is rolled back (plan B001, "След").
/// </summary>
internal sealed class SessionTrailStore(IHttpContextAccessor http) : ITrailStore
{
    // Session key; the session itself sits on IDistributedCache (memory, later Redis; ADR 0004).
    private const string Key = "trail";

    // Not injected: the store is scoped, but the session exists only inside an HTTP request, hence the accessor.
    private ISession Session
    {
        get
        {
            return http.HttpContext?.Session ?? throw new InvalidOperationException(
                "The trail is read only within a request.");
        }
    }

    /// <inheritdoc />
    public async Task<List<int>> LoadAsync(CancellationToken ct)
    {
        // The session loads lazily from the distributed cache; load explicitly so the read is asynchronous and cancellable.
        await Session.LoadAsync(ct);
        return Session.Get(Key) is { } bytes ? JsonSerializer.Deserialize<List<int>>(bytes) ?? [] : [];
    }

    /// <inheritdoc />
    public async Task SaveAsync(List<int> trail, CancellationToken ct)
    {
        // The oldest steps go first: the stack's top, where the traveller stands, is never touched.
        if (trail.Count > ITrailStore.MaxLength)
        {
            trail.RemoveRange(0, trail.Count - ITrailStore.MaxLength);
        }
        // Committed here, not left to the session middleware: the store does not rely on anything that runs after the handler.
        Session.Set(Key, JsonSerializer.SerializeToUtf8Bytes(trail));
        await Session.CommitAsync(ct);
    }
}
