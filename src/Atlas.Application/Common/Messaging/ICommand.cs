using MediatR;

namespace Atlas.Application.Common.Messaging;

/// <summary>A use case that writes to the author's layer (ADR 0002).</summary>
public interface ICommand<out TResponse> : IRequest<TResponse>, ICommandBase;
