using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Pipeline;
using FluentValidation;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Platform;

/// <summary>The validation behavior (TD-09): a bad input stops before the handler, with the message of the first failure.</summary>
public sealed class ValidationBehaviorTests
{
    [Fact]
    public async Task A_refused_input_throws_before_the_handler_runs()
    {
        var calls = new Calls();
        ISender sender = Build(calls);

        InvalidInputException thrown = await Assert.ThrowsAsync<InvalidInputException>(
            () => sender.Send(new Probe(-1), TestContext.Current.CancellationToken));

        Assert.Equal("test.first", thrown.Detail.Key);
        Assert.Equal("test.first", thrown.Message);
        Assert.Equal(0, calls.Handled);
    }

    [Fact]
    public async Task A_good_input_reaches_the_handler()
    {
        var calls = new Calls();
        ISender sender = Build(calls);

        string result = await sender.Send(new Probe(9), TestContext.Current.CancellationToken);

        Assert.Equal("done", result);
        Assert.Equal(1, calls.Handled);
    }

    [Fact]
    public async Task A_refused_input_does_not_call_the_next_step()
    {
        var behavior = new ValidationBehavior<Probe, string>([new ProbeValidator()]);
        bool nextCalled = false;

        await Assert.ThrowsAsync<InvalidInputException>(() => behavior.Handle(new Probe(-1), _ =>
        {
            nextCalled = true;
            return Task.FromResult("done");
        }, TestContext.Current.CancellationToken));

        Assert.False(nextCalled);
    }

    [Fact]
    public async Task With_two_validators_the_first_in_registration_order_wins()
    {
        var behavior = new ValidationBehavior<Probe, string>([new SecondValidator(), new ProbeValidator()]);

        InvalidInputException thrown = await Assert.ThrowsAsync<InvalidInputException>(() => behavior.Handle(new Probe(-1),
            _ => Task.FromResult("done"), TestContext.Current.CancellationToken));

        Assert.Equal("test.other", thrown.Detail.Key);
    }

    private static readonly MessageKey0 First = new("test.first");
    private static readonly MessageKey0 Second = new("test.second");
    private static readonly MessageKey0 Other = new("test.other");

    [Fact]
    public async Task A_rule_without_a_message_key_is_a_programming_error_not_an_english_text_for_the_client()
    {
        var behavior = new ValidationBehavior<Probe, string>([new BareValidator()]);

        await Assert.ThrowsAsync<InvalidOperationException>(() => behavior.Handle(new Probe(-1),
            _ => Task.FromResult("done"), TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task The_values_of_the_message_reach_the_exception()
    {
        var behavior = new ValidationBehavior<Probe, string>([new CountedValidator()]);

        InvalidInputException thrown = await Assert.ThrowsAsync<InvalidInputException>(() => behavior.Handle(new Probe(-1),
            _ => Task.FromResult("done"), TestContext.Current.CancellationToken));

        Assert.Equal("invalid-input.detail.question-too-long", thrown.Detail.Key);
        Assert.Equal([1000], thrown.Detail.Arguments);
    }

    private static ISender Build(Calls calls)
    {
        ServiceProvider services = new ServiceCollection()
            .AddSingleton(calls)
            .AddScoped<IValidator<Probe>, ProbeValidator>()
            .AddMediatR(cfg =>
            {
                cfg.RegisterServicesFromAssemblyContaining<ValidationBehaviorTests>();
                cfg.AddOpenBehavior(typeof(ValidationBehavior<,>));
            })
            .BuildServiceProvider();
        return services.CreateScope().ServiceProvider.GetRequiredService<ISender>();
    }

    internal sealed class Calls
    {
        public int Handled { get; set; }
    }

    internal sealed record Probe(int Value) : ICommand<string>;

    internal sealed class ProbeValidator : AbstractValidator<Probe>
    {
        public ProbeValidator()
        {
            RuleFor(p => p.Value).GreaterThan(0).WithMessageKey(First.With());
            RuleFor(p => p.Value).GreaterThan(5).WithMessageKey(Second.With());
        }
    }

    internal sealed class BareValidator : AbstractValidator<Probe>
    {
        public BareValidator() => RuleFor(p => p.Value).GreaterThan(0);
    }

    internal sealed class CountedValidator : AbstractValidator<Probe>
    {
        public CountedValidator() => RuleFor(p => p.Value).GreaterThan(0).WithMessageKey(MessageKey.QuestionTooLong.With(1000));
    }

    internal sealed class SecondValidator : AbstractValidator<Probe>
    {
        public SecondValidator() => RuleFor(p => p.Value).GreaterThan(0).WithMessageKey(Other.With());
    }

    internal sealed class ProbeHandler(Calls calls) : ICommandHandler<Probe, string>
    {
        public Task<string> Handle(Probe command, CancellationToken ct)
        {
            calls.Handled++;
            return Task.FromResult("done");
        }
    }
}
