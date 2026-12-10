using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Features;

/// <summary>Criterion 12 of spec B002: the host filter lets in only the names of the plan; the refusal has <c>nosniff</c> too.</summary>
public sealed class HostTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private int Port => factory.Services.GetRequiredService<ListenPlan>().Port;

    [Theory]
    [InlineData("example.com")]
    [InlineData("example.com:{port}")]
    [InlineData("[::1]:{port}")]
    [InlineData("[::1]")]
    [InlineData("192.168.50.10:{port}")]
    [InlineData("localhost.example.com")]
    public async Task A_name_outside_the_plan_is_400_with_nosniff(string host)
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await Get(client, "/api/sky", WithPort(host));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
        Assert.Equal("", await response.Content.ReadAsStringAsync(Ct));
    }

    [Theory]
    [InlineData("localhost:{port}")]
    [InlineData("127.0.0.1:{port}")]
    [InlineData("LOCALHOST:{port}")]
    [InlineData("localhost")]
    public async Task A_name_of_the_plan_is_answered(string host)
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await Get(client, "/api/sky", WithPort(host));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // HTTP/1.0 may come without Host; the framework lets such a request in unless AllowEmptyHosts is false. The in-memory server
    // cannot send one, so this runs on a real Kestrel with a raw socket.
    [Fact]
    public async Task A_request_without_a_Host_header_is_400()
    {
        using var kestrel = new KestrelFactory();
        kestrel.StartServer();
        using var socket = new TcpClient();
        await socket.ConnectAsync(IPAddress.Loopback, kestrel.Port, Ct);
        await using NetworkStream stream = socket.GetStream();
        await stream.WriteAsync(Encoding.ASCII.GetBytes("GET /api/sky HTTP/1.0\r\n\r\n"), Ct);

        using var reader = new StreamReader(stream, Encoding.ASCII);
        string statusLine = await reader.ReadLineAsync(Ct) ?? "";

        Assert.StartsWith("HTTP/1.1 400", statusLine, StringComparison.Ordinal);
    }

    [Fact]
    public async Task The_host_of_the_test_client_is_one_of_the_plan()
    {
        using HttpClient client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/sky", Ct)).StatusCode);
    }

    private string WithPort(string host)
        => host.Replace("{port}", Port.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);

    private static async Task<HttpResponseMessage> Get(HttpClient client, string path, string host)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Host = host;
        return await client.SendAsync(request, Ct);
    }
}
