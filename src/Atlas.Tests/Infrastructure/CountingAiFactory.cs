using Atlas.Application.Common.Ai;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service under test with a gateway of the AI that counts its calls and fails them: a test that expects "the AI was not asked"
/// reads <see cref="Calls"/> (spec B002, criterion 11).
/// </summary>
public sealed class CountingAiFactory : AtlasFactory
{
    private readonly CountingGateway _gateway = new();

    /// <summary>How many times the AI was asked through the service.</summary>
    public int Calls => _gateway.Calls;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<IAiGateway>(_gateway));
    }

    private sealed class CountingGateway : IAiGateway
    {
        private int _calls;

        public int Calls => Volatile.Read(ref _calls);

        public Task<AiReply> AskAsync(AiRequest request, CancellationToken ct)
        {
            Interlocked.Increment(ref _calls);
            throw new InvalidOperationException("The AI must not be asked in this test.");
        }
    }
}
