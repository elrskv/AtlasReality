using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The service under test for the cards with room for the checks and without its background part, whose log is kept in memory: for the
/// tests that look at what the service writes when a check goes wrong in a way nobody sees on the card.
/// </summary>
public sealed class CardLogFactory() : CardFactory(20, worker: false)
{
    private readonly CapturingLogProvider _provider = new();

    /// <summary>The log of the service, the messages and the exceptions they carry.</summary>
    internal CapturingLogProvider Logs => _provider;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureLogging(logging => logging.AddProvider(_provider));
    }
}
