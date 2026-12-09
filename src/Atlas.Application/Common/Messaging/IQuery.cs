using MediatR;

namespace Atlas.Service.Platform.Messaging;

/// <summary>A use case that only reads. Never writes (ADR 0002).</summary>
public interface IQuery<out TResponse> : IRequest<TResponse>;
