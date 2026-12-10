using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Platform;

/// <summary>
/// The premise of the session queue (plan B001, section 4): the cookie value of the session is readable before the session is
/// loaded, while <c>Session.Id</c> loads it. A lock keyed by <c>Session.Id</c> would be taken after the load and the second request
/// would read a stale trail.
/// </summary>
public sealed class SessionLoadTests
{
    private const string CookieName = ".atlas.session";

    [Fact]
    public async Task The_cookie_value_is_readable_without_the_session_but_Session_Id_loads_it()
    {
        var cache = new CountingCache();
        WebApplicationBuilder builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddSingleton<IDistributedCache>(cache);
        builder.Services.AddSession(o => o.Cookie.Name = CookieName);
        await using WebApplication app = builder.Build();
        app.UseSession();
        app.MapGet("/set", async (HttpContext http) =>
        {
            http.Session.SetString("k", "v");
            await http.Session.CommitAsync(http.RequestAborted);
        });
        app.MapGet("/cookie", (HttpContext http) => http.Request.Cookies[CookieName]);
        app.MapGet("/id", (HttpContext http) => http.Session.Id);
        CancellationToken ct = TestContext.Current.CancellationToken;
        await app.StartAsync(ct);
        using HttpClient client = app.GetTestClient();
        // The test client keeps no cookies: carry the one of the session by hand.
        HttpResponseMessage created = await client.GetAsync("/set", ct);
        string sent = created.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        cache.Reset();

        string cookie = await GetAsync(client, "/cookie", sent, ct);
        int afterCookie = cache.Reads;
        await GetAsync(client, "/id", sent, ct);

        Assert.NotEmpty(cookie);
        Assert.Equal(0, afterCookie);
        Assert.True(cache.Reads > 0, "Session.Id did not load the session.");
    }

    private static async Task<string> GetAsync(HttpClient client, string path, string cookie, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Add("Cookie", cookie);
        using HttpResponseMessage response = await client.SendAsync(request, ct);
        return await response.Content.ReadAsStringAsync(ct);
    }

    private sealed class CountingCache : IDistributedCache
    {
        private readonly Dictionary<string, byte[]> _items = [];
        private int _reads;

        public int Reads => Volatile.Read(ref _reads);

        public void Reset() => Volatile.Write(ref _reads, 0);

        public byte[]? Get(string key)
        {
            Interlocked.Increment(ref _reads);
            lock (_items)
            {
                return _items.GetValueOrDefault(key);
            }
        }

        public Task<byte[]?> GetAsync(string key, CancellationToken token = default) => Task.FromResult(Get(key));

        public void Refresh(string key)
        {
        }

        public Task RefreshAsync(string key, CancellationToken token = default) => Task.CompletedTask;

        public void Remove(string key)
        {
            lock (_items)
            {
                _items.Remove(key);
            }
        }

        public Task RemoveAsync(string key, CancellationToken token = default)
        {
            Remove(key);
            return Task.CompletedTask;
        }

        public void Set(string key, byte[] value, DistributedCacheEntryOptions options)
        {
            lock (_items)
            {
                _items[key] = value;
            }
        }

        public Task SetAsync(string key, byte[] value, DistributedCacheEntryOptions options, CancellationToken token = default)
        {
            Set(key, value, options);
            return Task.CompletedTask;
        }
    }
}
