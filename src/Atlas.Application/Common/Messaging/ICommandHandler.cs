using MediatR;

namespace Atlas.Application.Common.Messaging;

/// <summary>
/// Handler of a command: MediatR's <c>IRequestHandler</c> narrowed to <see cref="ICommand{TResponse}"/> (ADR 0002).
/// By convention it takes <c>IAtlasDb</c>; the types do not enforce it, review does.
/// Found by assembly scanning in <c>AddAtlasApplication</c>.
/// </summary>
/// <typeparam name="TCommand">The command it handles.</typeparam>
/// <typeparam name="TResponse">What it returns.</typeparam>
public interface ICommandHandler<in TCommand, TResponse> : IRequestHandler<TCommand, TResponse>
    where TCommand : ICommand<TResponse>;
