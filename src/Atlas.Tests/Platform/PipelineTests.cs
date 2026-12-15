using Atlas.Application;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;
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

    // MediatR 12.5.0 builds the chain from the registrations in the order they were added, the first one outermost (ADR 0005 left it
    // unverified): the order of the pipeline of a question is log, submission, validation, dry run, handler (spec B001, clarification 17).
    [Fact]
    public void The_behaviors_of_a_question_run_in_the_order_log_submission_validation_dry_run()
    {
        using ServiceProvider services = new ServiceCollection()
            .AddLogging()
            .AddSingleton(TimeProvider.System)
            .AddOptions<QuestionOptions>().Services
            .AddScoped<WriteMode>()
            .AddScoped<ISubmissionReader, NoSubmissionReader>()
            .AddAtlasApplication()
            .BuildServiceProvider(validateScopes: true);
        using IServiceScope scope = services.CreateScope();

        Type[] order = [.. scope.ServiceProvider
            .GetServices<IPipelineBehavior<Atlas.Application.Features.Questions.AskQuestion.Command, QuestionView>>()
            .Select(b => b.GetType().GetGenericTypeDefinition())];

        Assert.Equal(
            [typeof(LoggingBehavior<,>), typeof(SubmissionBehavior<,>), typeof(ValidationBehavior<,>), typeof(DryRunBehavior<,>)], order);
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

    private sealed class NoSubmissionReader : ISubmissionReader
    {
        public Task<SubmittedQuestion?> FindAsync(Guid id, CancellationToken ct) => Task.FromResult<SubmittedQuestion?>(null);

        public Task<CommitState> StatusAsync(long transactionId, CancellationToken ct) => Task.FromResult(CommitState.Unknown);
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
