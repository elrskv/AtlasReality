using MediatR;

namespace Atlas.Application.Common.Messaging;

/// <summary>
/// Handler of a query: MediatR's <c>IRequestHandler</c> narrowed to <see cref="IQuery{TResponse}"/> (ADR 0002).
/// By convention it takes <c>IAtlasReadDb</c> or a reader; the types do not enforce it, review does.
/// Found by assembly scanning in <c>AddAtlasApplication</c>.
/// </summary>
/// <typeparam name="TQuery">The query it handles.</typeparam>
/// <typeparam name="TResponse">What it returns.</typeparam>
public interface IQueryHandler<in TQuery, TResponse> : IRequestHandler<TQuery, TResponse>
    where TQuery : IQuery<TResponse>;
