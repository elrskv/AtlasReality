using Atlas.Tests.Infrastructure.Gates;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service under test with the recorded answers as they are (the replay gateway, its delays and its limit of 180 seconds) and a
/// clock that moves only when the test moves it: a delay of the file passes in a moment of the test.
/// </summary>
public sealed class ReplayClockFactory : AtlasFactory
{
    /// <summary>The clock of the service.</summary>
    public ManualTimeProvider Clock { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
        });
    }
}
