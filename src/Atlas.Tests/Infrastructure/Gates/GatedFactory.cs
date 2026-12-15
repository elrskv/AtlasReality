using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Readers;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The service under test with the points a test may stop at or watch (<see cref="GateHooks"/>): the AI answers from the script of the
/// test, and the reads of the numbers of submission, the lock, the write transactions are wrapped. Nothing of the product changes; the
/// wrappers are put on by <c>ConfigureTestServices</c> (plan B001 1.3, section 9). A test that moves the clock makes the factory with
/// <see cref="Time"/> set.
/// </summary>
public class GatedFactory : AtlasFactory
{
    /// <summary>The points of the service this test controls.</summary>
    public GateHooks Hooks { get; } = new();

    /// <summary>The clock of the service when it must be the test's own; null leaves the system clock.</summary>
    protected virtual ManualTimeProvider? Time => null;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            // Every request is marked with the generation of the test it entered under, before anything else runs.
            services.AddSingleton<IStartupFilter>(new EnterRequestFilter(Hooks));

            services.RemoveAll<IAiGateway>();
            services.AddSingleton<IAiGateway>(new ScriptedAi(Hooks));

            // The lock is a singleton of the process: one inner lock for the life of the service, wrapped once.
            services.RemoveAll<ISubmissionLock>();
            services.AddSingleton<ISubmissionLock>(new LockSpy(new SubmissionLock(), Hooks));

            // The lock of the cards is a singleton too: the board itself, wrapped once on its way to the handlers.
            services.RemoveAll<ICardLock>();
            services.AddSingleton<ICardLock>(sp => new CardLockSpy(sp.GetRequiredService<CardBoard>(), Hooks));

            services.RemoveAll<IVerificationBudget>();
            services.AddScoped<IVerificationBudget>(
                sp => new BudgetSpy(ActivatorUtilities.CreateInstance<VerificationBudget>(sp), Hooks));

            services.RemoveAll<ICommitOutcome>();
            services.AddScoped<ICommitOutcome>(sp => new OutcomeSpy(ActivatorUtilities.CreateInstance<CommitOutcome>(sp), Hooks));

            services.RemoveAll<IWrittenKnowledgeReader>();
            services.AddScoped<IWrittenKnowledgeReader>(
                sp => new WrittenReaderSpy(ActivatorUtilities.CreateInstance<WrittenKnowledgeReader>(sp), Hooks));

            services.RemoveAll<ISubmissionReader>();
            services.AddScoped<ISubmissionReader>(sp => new ReaderSpy(ActivatorUtilities.CreateInstance<SubmissionReader>(sp), Hooks));

            services.RemoveAll<IWriteTransactions>();
            services.AddScoped<IWriteTransactions>(
                sp => new TransactionsSpy(
                    ActivatorUtilities.CreateInstance<WriteTransactions>(sp), sp.GetRequiredService<AtlasDbContext>(), Hooks));

            // Composed with the interceptors the product adds itself.
            services.ConfigureDbContext<AtlasDbContext>(
                o => o.AddInterceptors(new SaveSpy(Hooks), new ReadSpy(Hooks), new CommitSpy(Hooks)));

            if (Time is { } time)
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(time);
            }
        });
    }
}

/// <summary>Puts first in the pipeline a step that marks each request with the generation of the test it entered under.</summary>
internal sealed class EnterRequestFilter(GateHooks hooks) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        void Build(IApplicationBuilder app)
        {
            app.Use(EnterAsync);
            next(app);
        }

        return Build;
    }

    // Set here, the mark flows into everything the request awaits, its late commit included; the count lets cleanup wait for it.
    private async Task EnterAsync(HttpContext context, RequestDelegate next)
    {
        hooks.EnterRequest();
        hooks.RequestStarted();
        try
        {
            await next(context);
        }
        finally
        {
            hooks.RequestEnded();
        }
    }
}

/// <summary>A gated service whose clock moves only when the test moves it.</summary>
public sealed class GatedClockFactory : GatedFactory
{
    private readonly ManualTimeProvider _clock = new();

    /// <summary>The clock of the service.</summary>
    public ManualTimeProvider Clock => _clock;

    protected override ManualTimeProvider? Time => _clock;
}
