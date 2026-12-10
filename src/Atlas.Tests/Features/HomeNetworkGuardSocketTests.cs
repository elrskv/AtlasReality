using System.Net;
using System.Net.Sockets;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Features;

/// <summary>
/// The guard of the home network on real sockets (spec B002, plan 1.1, amendment 1): the in-memory server cannot cut a connection, so
/// this runs on the real Kestrel of <see cref="KestrelFactory"/>. 127.0.0.2 is a loopback address of Windows (all of 127.0.0.0/8) and
/// stands for the home address of the plan; the guard treats the home address itself as not loopback while the network is not confirmed.
/// </summary>
public sealed class HomeNetworkGuardSocketTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    // Confirm, answer; revoke, and a kept-alive connection is cut on its next request, as a new one is; 127.0.0.1 keeps answering.
    [Fact]
    public async Task A_revoked_network_cuts_a_kept_alive_connection_on_its_next_request_and_loopback_still_answers()
    {
        // A state that holds a confirmation for good: this test moves it by hand and the clock never ages it.
        var state = new HomeNetworkState(new ManualTimeProvider(), confirmedAtStart: true);
        using var factory = new KestrelFactory { PlanFor = HomeOn127002, HomeState = state };
        factory.StartServer();
        // One connection per host, kept alive between the requests.
        using var client = new HttpClient();
        using var other = new HttpClient();
        string home = $"http://127.0.0.2:{factory.Port}/api/sky";
        string loopback = $"http://127.0.0.1:{factory.Port}/api/sky";
        state.Confirm();

        HttpResponseMessage answered = await client.GetAsync(home, Ct);
        state.Revoke();
        HttpRequestException kept = await Assert.ThrowsAnyAsync<HttpRequestException>(() => client.GetAsync(home, Ct));
        HttpRequestException fresh = await Assert.ThrowsAnyAsync<HttpRequestException>(() => other.GetAsync(home, Ct));
        HttpResponseMessage local = await client.GetAsync(loopback, Ct);
        state.Confirm();
        HttpResponseMessage back = await client.GetAsync(home, Ct);

        Assert.Equal(HttpStatusCode.OK, answered.StatusCode);
        AssertConnectionReset(kept);
        AssertConnectionReset(fresh);
        Assert.Equal(HttpStatusCode.OK, local.StatusCode);
        Assert.Equal(HttpStatusCode.OK, back.StatusCode);
    }

    // Abort() of the server resets the connection: the client sees a reset of the transport, not an answer and not a refusal.
    private static void AssertConnectionReset(HttpRequestException error)
    {
        IOException transport = Assert.IsType<IOException>(error.InnerException);
        SocketException socket = Assert.IsType<SocketException>(transport.InnerException);
        Assert.Equal(SocketError.ConnectionReset, socket.SocketErrorCode);
    }

    private static ListenPlan HomeOn127002(int port)
    {
        var home = IPAddress.Parse("127.0.0.2");
        return new ListenPlan(
            port,
            [IPAddress.Loopback, home],
            ["localhost", "127.0.0.1", "127.0.0.2"],
            [$"http://localhost:{port}", $"http://127.0.0.1:{port}", $"http://127.0.0.2:{port}"],
            [],
            new HomeNetwork(home, TestNetwork.Router));
    }
}
