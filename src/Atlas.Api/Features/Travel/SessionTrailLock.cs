using Atlas.Application.Features.Travel;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Features.Travel;

/// <summary>
/// The queue of a session (spec B001, clarification 25), keyed by the value of the session cookie. Not by <c>Session.Id</c>: reading
/// it loads the session before the lock, and the second request would read the old trail. A request without the cookie starts a
/// new session and has no rival, so it takes no lock.
/// </summary>
internal sealed class SessionTrailLock(IHttpContextAccessor http, IOptions<SessionOptions> options, KeyedLocks locks) : ITrailLock
{
    private static readonly IDisposable Nothing = new NoLock();

    /// <inheritdoc />
    public async Task<IDisposable> EnterAsync(CancellationToken ct)
    {
        string? cookie = http.HttpContext is { } context && options.Value.Cookie.Name is { } name ? context.Request.Cookies[name] : null;
        return string.IsNullOrEmpty(cookie) ? Nothing : await locks.EnterAsync(cookie, ct);
    }

    private sealed class NoLock : IDisposable
    {
        public void Dispose()
        {
        }
    }
}
