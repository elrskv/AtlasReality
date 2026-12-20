using System.Diagnostics.CodeAnalysis;
using System.Text.Json;
using Atlas.Application.Features.Travel;
using Microsoft.AspNetCore.Http.Features;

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
        // Committed here, not left to the session middleware: the store does not rely on anything that runs after the handler.
        ISession session = Session;
        session.Set(Key, JsonSerializer.SerializeToUtf8Bytes(trail));
        try
        {
            await session.CommitAsync(ct);
        }
        catch
        {
            // A failed commit leaves the session dirty, and the session middleware commits it once more after the handler has let go of
            // its lock: that write could overwrite the newer trail of another flight (clarification 25). The step is lost, as the
            // failure says; what stays is the last trail that was saved.
            AbandonSession();
            throw;
        }
    }

    // The middleware commits what its feature holds; a session that cannot be committed takes the place of the dirty one.
    private void AbandonSession()
    {
        if (http.HttpContext?.Features.Get<ISessionFeature>() is { Session: { } dirty } feature)
        {
            feature.Session = new UncommittedSession(dirty);
        }
    }

    // The session as it is, except that nothing of it is ever written.
    private sealed class UncommittedSession(ISession inner) : ISession
    {
        public bool IsAvailable => inner.IsAvailable;

        public string Id => inner.Id;

        public IEnumerable<string> Keys => inner.Keys;

        public Task LoadAsync(CancellationToken cancellationToken = default) => inner.LoadAsync(cancellationToken);

        public Task CommitAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;

        public bool TryGetValue(string key, [NotNullWhen(true)] out byte[]? value) => inner.TryGetValue(key, out value);

        public void Set(string key, byte[] value) => inner.Set(key, value);

        public void Remove(string key) => inner.Remove(key);

        public void Clear() => inner.Clear();
    }
}
