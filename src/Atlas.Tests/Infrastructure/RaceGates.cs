using Atlas.Application.Features.Travel;
using Atlas.Api.Features.Travel;
using Atlas.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// Gates for the race tests (plan B001, section 9): wrappers over the real services, put in by <c>ConfigureTestServices</c>; the
/// product code has no place "for a test".
/// </summary>
internal static class RaceGates
{
    /// <summary>How long a gate waits for the other request before it lets go; the test then judges by the facts.</summary>
    public static readonly TimeSpan Patience = TimeSpan.FromSeconds(3);

    /// <summary>Waits for <paramref name="signal"/> but not longer than <see cref="Patience"/>.</summary>
    public static async Task WaitAsync(Task signal)
    {
        try
        {
            await signal.WaitAsync(Patience);
        }
        catch (TimeoutException)
        {
            // Let go: the other request never came, and the test judges by what is in the database.
        }
    }
}

/// <summary>
/// The service with a gate on the session trail: the first save is held until another request has read the trail, so that two
/// flights of one session overlap. Without a queue the second reads the old trail and one step is lost; with it the second waits
/// for the first and the gate lets go after <see cref="RaceGates.Patience"/>.
/// </summary>
public sealed class TrailGateFactory : AtlasFactory
{
    private readonly TrailGate _gate = new();

    /// <summary>Starts holding the next first save and counting reads again.</summary>
    public void Arm() => _gate.Arm();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton(_gate);
            services.AddScoped<ITrailStore>(sp => new GatedTrailStore(ActivatorUtilities.CreateInstance<SessionTrailStore>(sp), _gate));
        });
    }

    private sealed class TrailGate
    {
        private TaskCompletionSource _secondRead = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _reads;
        private int _held = 1;

        public void Arm()
        {
            _secondRead = new(TaskCreationOptions.RunContinuationsAsynchronously);
            Volatile.Write(ref _reads, 0);
            Volatile.Write(ref _held, 0);
        }

        public void Read()
        {
            if (Interlocked.Increment(ref _reads) >= 2)
            {
                _secondRead.TrySetResult();
            }
        }

        public Task? TakeHold() => Interlocked.Exchange(ref _held, 1) == 0 ? _secondRead.Task : null;
    }

    private sealed class GatedTrailStore(ITrailStore inner, TrailGate gate) : ITrailStore
    {
        public async Task<List<int>> LoadAsync(CancellationToken ct)
        {
            List<int> trail = await inner.LoadAsync(ct);
            gate.Read();
            return trail;
        }

        public async Task SaveAsync(List<int> trail, CancellationToken ct)
        {
            if (gate.TakeHold() is { } hold)
            {
                await RaceGates.WaitAsync(hold);
            }

            await inner.SaveAsync(trail, ct);
        }
    }
}

/// <summary>
/// The service with a gate on the visit insert: the first request to reach it waits for the second, so that both inserts of one star
/// go out at once.
/// </summary>
public sealed class VisitGateFactory : AtlasFactory
{
    private readonly VisitGate _gate = new();

    /// <summary>Starts waiting for two inserts to meet.</summary>
    public void Arm() => _gate.Arm();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
            services.AddScoped<IVisitWriter>(sp => new GatedVisitWriter(ActivatorUtilities.CreateInstance<VisitWriter>(sp), _gate)));
    }

    private sealed class VisitGate
    {
        private TaskCompletionSource _met = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _arrived;

        public void Arm()
        {
            _met = new(TaskCreationOptions.RunContinuationsAsynchronously);
            Volatile.Write(ref _arrived, 0);
        }

        public Task Arrive()
        {
            if (Interlocked.Increment(ref _arrived) >= 2)
            {
                _met.TrySetResult();
            }

            return _met.Task;
        }
    }

    private sealed class GatedVisitWriter(IVisitWriter inner, VisitGate gate) : IVisitWriter
    {
        public async Task<bool> AddFirstAsync(int knowledgeId, int? fromId, CancellationToken ct)
        {
            await RaceGates.WaitAsync(gate.Arrive());
            return await inner.AddFirstAsync(knowledgeId, fromId, ct);
        }
    }
}
