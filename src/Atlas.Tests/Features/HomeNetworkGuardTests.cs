using System.Net;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Features;

/// <summary>
/// The first step of the application (spec B002, plan 1.1, amendment 1): while the home network is not confirmed, a request that came in
/// on the home address is cut off, the loopback address answers as always, and the step stands before the sky, the guards and the API.
/// The state is set by hand on <see cref="HomeFactory"/>, which runs without the watch, and put back after every test.
/// </summary>
public sealed class HomeNetworkGuardTests(HomeFactory factory) : IClassFixture<HomeFactory>
{
    private const string Home = "192.168.50.10";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private IHomeNetworkState State => factory.Services.GetRequiredService<IHomeNetworkState>();

    [Fact]
    public async Task A_confirmed_network_is_answered_on_the_home_address()
    {
        State.Confirm();

        HttpResponseMessage response = await Send(HttpMethod.Get, "/api/sky", Home);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData("GET", "/api/sky")]
    [InlineData("GET", "/")]
    [InlineData("GET", "/swagger/index.html")]
    [InlineData("POST", "/api/trail/back")]
    public async Task A_network_that_is_not_confirmed_cuts_the_request_off_on_the_home_address_whatever_it_asks(string method, string path)
    {
        State.Revoke();
        try
        {
            await Assert.ThrowsAnyAsync<Exception>(() => Send(new HttpMethod(method), path, Home));
        }
        finally
        {
            State.Confirm();
        }
    }

    // Fail closed: whatever is not the loopback address is cut off while the network is not confirmed, an unknown address included.
    [Theory]
    [InlineData("none")]
    [InlineData("192.168.50.99")]
    [InlineData("10.1.2.3")]
    [InlineData("fe80::1")]
    public async Task A_network_that_is_not_confirmed_cuts_off_every_address_that_is_not_loopback_even_an_unknown_one(string local)
    {
        State.Revoke();
        try
        {
            await Assert.ThrowsAnyAsync<Exception>(() => Send(HttpMethod.Get, "/api/sky", local));
        }
        finally
        {
            State.Confirm();
        }
    }

    // The watch would confirm the made-up network on its own thread and undo what a test set by hand: under the factory it is absent.
    [Fact]
    public void The_factory_runs_without_the_watch()
    {
        Assert.DoesNotContain(
            factory.Services.GetServices<Microsoft.Extensions.Hosting.IHostedService>(), service => service is HomeNetworkWatch);
    }

    // The guard is before the guard of the origin: a foreign page asking the closed address is cut off, not told 403.
    [Fact]
    public async Task The_guard_is_in_front_of_the_origin_check()
    {
        State.Revoke();
        try
        {
            await Assert.ThrowsAnyAsync<Exception>(() => Send(HttpMethod.Post, "/api/trail/back", Home, "http://example.com"));
        }
        finally
        {
            State.Confirm();
        }
    }

    [Theory]
    [InlineData("127.0.0.1")]
    [InlineData("127.0.0.2")]
    public async Task The_loopback_address_answers_while_the_home_network_is_not_confirmed(string local)
    {
        State.Revoke();
        try
        {
            HttpResponseMessage response = await Send(HttpMethod.Get, "/api/sky", local);

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
        finally
        {
            State.Confirm();
        }
    }

    // After the network is confirmed again the same address answers: the access returns with the state, the step keeps no memory.
    [Fact]
    public async Task The_home_address_answers_again_when_the_network_is_confirmed_again()
    {
        State.Revoke();
        await Assert.ThrowsAnyAsync<Exception>(() => Send(HttpMethod.Get, "/api/sky", Home));

        State.Confirm();

        HttpResponseMessage response = await Send(HttpMethod.Get, "/api/sky", Home);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, string local, string? origin = null)
    {
        using HttpClient client = factory.CreateClient();
        using var request = new HttpRequestMessage(method, path);
        request.Headers.TryAddWithoutValidation(LocalAddressStartupFilter.Header, local);
        request.Headers.Host = local == Home ? $"{Home}:{factory.Services.GetRequiredService<ListenPlan>().Port}" : "localhost";
        if (origin is not null)
        {
            request.Headers.TryAddWithoutValidation("Origin", origin);
        }

        return await client.SendAsync(request, Ct);
    }
}
