using System.Net;
using System.Net.Sockets;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Features;

/// <summary>
/// Kestrel reloads its endpoints from the <c>Kestrel</c> section while the service runs. The plan is the only source of the endpoints
/// (constitution, article 8), so a section added after the start must open nothing.
/// </summary>
public sealed class KestrelReloadTests
{
    [Fact]
    public async Task An_endpoint_added_to_the_configuration_while_the_service_runs_listens_nowhere()
    {
        using var factory = new KestrelFactory();
        factory.StartServer();
        int extra = KestrelFactory.FreePort();

        var configuration = (IConfigurationRoot)factory.Services.GetRequiredService<IConfiguration>();
        configuration["Kestrel:Endpoints:Extra:Url"] = $"http://127.0.0.1:{extra}";
        // What a changed appsettings.json does: the providers load again and the change token fires.
        configuration.Reload();

        Assert.False(await Listens(extra), "Kestrel opened an endpoint that is not in the plan");
    }

    // Reloading is asynchronous: give it time to open the endpoint before saying that it did not.
    private static async Task<bool> Listens(int port)
    {
        for (int attempt = 0; attempt < 20; attempt++)
        {
            using var client = new TcpClient();
            try
            {
                await client.ConnectAsync(IPAddress.Loopback, port, TestContext.Current.CancellationToken);
                return true;
            }
            catch (SocketException)
            {
                await Task.Delay(150, TestContext.Current.CancellationToken);
            }
        }

        return false;
    }
}
