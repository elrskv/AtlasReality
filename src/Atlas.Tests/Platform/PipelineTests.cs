using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Pipeline;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace Atlas.Tests.Platform;

/// <summary>
/// The pipeline of MediatR 12.5.0 on .NET 11 (ADR 0005 left behaviors unverified): the dry run rolls back commands only.
/// No database: the write context is replaced by a recorder.
/// </summary>
public sealed class PipelineTests
{
    [Fact]
    public async Task A_dry_command_is_rolled_back()
    {
        (ISender sender, Recorder recorder) = Build(dry: true);

        string result = await sender.Send(new Write(), TestContext.Current.CancellationToken);

        Assert.Equal("written", result);
        Assert.Equal(1, recorder.RolledBack);
    }

    [Fact]
    public async Task A_dry_command_that_throws_is_still_rolled_back()
    {
        (ISender sender, Recorder recorder) = Build(dry: true);

        await Assert.ThrowsAsync<NotFoundException>(() => sender.Send(new Fail(), TestContext.Current.CancellationToken));

        Assert.Equal(1, recorder.RolledBack);
    }

    [Fact]
    public async Task A_command_that_is_not_dry_is_not_rolled_back()
    {
        (ISender sender, Recorder recorder) = Build(dry: false);

        await sender.Send(new Write(), TestContext.Current.CancellationToken);

        Assert.Equal(0, recorder.RolledBack);
    }

    [Fact]
    public async Task A_query_is_never_rolled_back()
    {
        (ISender sender, Recorder recorder) = Build(dry: true);

        string result = await sender.Send(new Read(), TestContext.Current.CancellationToken);

        Assert.Equal("read", result);
        Assert.Equal(0, recorder.RolledBack);
    }

    private static (ISender Sender, Recorder Recorder) Build(bool dry)
    {
        var recorder = new Recorder();
        ServiceProvider services = new ServiceCollection()
            .AddSingleton(typeof(ILogger<>), typeof(NullLogger<>))
            .AddScoped(_ => new WriteMode { IsDry = dry })
            .AddSingleton<IDryRunScope>(recorder)
            .AddMediatR(cfg =>
            {
                cfg.RegisterServicesFromAssemblyContaining<PipelineTests>();
                cfg.AddOpenBehavior(typeof(LoggingBehavior<,>));
                cfg.AddOpenBehavior(typeof(DryRunBehavior<,>));
            })
            .BuildServiceProvider();
        return (services.CreateScope().ServiceProvider.GetRequiredService<ISender>(), recorder);
    }

    internal sealed record Write : ICommand<string>;

    internal sealed record Read : IQuery<string>;

    internal sealed record Fail : ICommand<string>;

    internal sealed class FailHandler : ICommandHandler<Fail, string>
    {
        public Task<string> Handle(Fail request, CancellationToken cancellationToken) =>
            throw new NotFoundException(MessageKey.KnowledgeMissing.With(1));
    }

    internal sealed class WriteHandler : ICommandHandler<Write, string>
    {
        public Task<string> Handle(Write request, CancellationToken cancellationToken) => Task.FromResult("written");
    }

    internal sealed class ReadHandler : IQueryHandler<Read, string>
    {
        public Task<string> Handle(Read request, CancellationToken cancellationToken) => Task.FromResult("read");
    }

    private sealed class Recorder : IDryRunScope
    {
        public int RolledBack { get; private set; }

        public Task RollBackAsync(CancellationToken ct)
        {
            RolledBack++;
            return Task.CompletedTask;
        }
    }
}
