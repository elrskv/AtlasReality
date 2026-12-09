using MediatR;

namespace Atlas.Service.Platform.Messaging;

/// <summary>A use case that writes to the author's layer (ADR 0002).</summary>
public interface ICommand<out TResponse> : IRequest<TResponse>, ICommandBase;
