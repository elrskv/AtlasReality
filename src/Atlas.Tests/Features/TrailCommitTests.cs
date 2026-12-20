using System.Net;
using Atlas.Application.Features.Travel;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Features;

/// <summary>
/// Spec B001, clarification 25: a flight whose session write failed must not write its trail again after its lock is gone, over the
/// newer trail of another flight.
/// </summary>
public sealed class TrailCommitTests(TestDatabase database, FailingCommitFactory factory)
    : ScenarioTest(database, factory), IClassFixture<FailingCommitFactory>
{
    [Fact]
    public async Task A_flight_whose_session_write_failed_does_not_overwrite_the_trail_of_the_next_flight()
    {
        int start = await IdOfAsync("Свет");
        int a = await UnvisitedAsync(0);
        int b = await UnvisitedAsync(1);
        // The session gets its cookie with the first flight.
        await ReadAsync<Arrival>(await Client.PostAsJsonAsync("/api/trail/flights", new { to = start }, Ct));
        factory.Arm();

        using var failing = new HttpRequestMessage(HttpMethod.Post, "/api/trail/flights") { Content = JsonContent.Create(new { to = a }) };
        failing.Headers.Add(FailingCommitFactory.Header, "1");
        Task<HttpResponseMessage> first = Client.SendAsync(failing, Ct);
        await factory.FirstWriteFailed.WaitAsync(RaceGates.Patience * 2, Ct);
        HttpResponseMessage second = await Client.PostAsJsonAsync("/api/trail/flights", new { to = b }, Ct);
        using HttpResponseMessage firstResponse = await first;

        Assert.Equal(HttpStatusCode.InternalServerError, firstResponse.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        TrailView trail = await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct));
        Assert.Equal(b, trail.StandingAt);
    }
}

/// <summary>
/// The service whose session cache fails the first write of a marked request and holds every later write of that request until
/// another request has written: the retry of the session middleware, if there is one, then comes last.
/// </summary>
public sealed class FailingCommitFactory : AtlasFactory
{
    /// <summary>The header that marks the request whose write fails.</summary>
    public const string Header = "X-Fail-Session-Write";

    private readonly TaskCompletionSource _failed = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private TaskCompletionSource _otherWrote = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _armed;

    /// <summary>Completes when the first write of the marked request has failed.</summary>
    public Task FirstWriteFailed => _failed.Task;

    /// <summary>Makes the next marked request fail once.</summary>
    public void Arm() => Volatile.Write(ref _armed, 1);

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<IDistributedCache>(sp => new FailingCache(
            new MemoryDistributedCache(Options.Create(new MemoryDistributedCacheOptions())),
            sp.GetRequiredService<IHttpContextAccessor>(),
            this)));
    }

    private static bool Marked(IHttpContextAccessor http) => http.HttpContext?.Request.Headers.ContainsKey(Header) == true;

    private sealed class FailingCache(IDistributedCache inner, IHttpContextAccessor http, FailingCommitFactory owner) : IDistributedCache
    {
        private int _failedOnce;

        public byte[]? Get(string key) => inner.Get(key);

        public Task<byte[]?> GetAsync(string key, CancellationToken token = default) => inner.GetAsync(key, token);

        public void Refresh(string key) => inner.Refresh(key);

        public Task RefreshAsync(string key, CancellationToken token = default) => inner.RefreshAsync(key, token);

        public void Remove(string key) => inner.Remove(key);

        public Task RemoveAsync(string key, CancellationToken token = default) => inner.RemoveAsync(key, token);

        public void Set(string key, byte[] value, DistributedCacheEntryOptions options) => inner.Set(key, value, options);

        public async Task SetAsync(string key, byte[] value, DistributedCacheEntryOptions options, CancellationToken token = default)
        {
            if (Marked(http) && Volatile.Read(ref owner._armed) == 1)
            {
                if (Interlocked.Exchange(ref _failedOnce, 1) == 0)
                {
                    owner._failed.TrySetResult();
                    throw new IOException("The session cache is down.");
                }

                // A later write of the failed request: let the other request write first.
                await RaceGates.WaitAsync(owner._otherWrote.Task);
                await inner.SetAsync(key, value, options, token);
                return;
            }

            await inner.SetAsync(key, value, options, token);
            if (Volatile.Read(ref owner._armed) == 1)
            {
                owner._otherWrote.TrySetResult();
            }
        }
    }
}
