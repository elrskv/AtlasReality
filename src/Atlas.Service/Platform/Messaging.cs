using MediatR;

namespace Atlas.Service.Platform;

/// <summary>Marks a request that writes. Used by pipeline behaviors that apply to commands only.</summary>
public interface ICommandBase;

/// <summary>A use case that writes to the author's layer (ADR 0002).</summary>
public interface ICommand<out TResponse> : IRequest<TResponse>, ICommandBase;

/// <summary>A use case that only reads. Never writes (ADR 0002).</summary>
public interface IQuery<out TResponse> : IRequest<TResponse>;

public interface ICommandHandler<in TCommand, TResponse> : IRequestHandler<TCommand, TResponse>
    where TCommand : ICommand<TResponse>;

public interface IQueryHandler<in TQuery, TResponse> : IRequestHandler<TQuery, TResponse>
    where TQuery : IQuery<TResponse>;
