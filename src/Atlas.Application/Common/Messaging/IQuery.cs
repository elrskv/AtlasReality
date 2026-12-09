using MediatR;

namespace Atlas.Application.Common.Messaging;

/// <summary>
/// A use case that only reads. Never writes (ADR 0002). A thin wrapper over MediatR 12.5.0 <c>IRequest&lt;TResponse&gt;</c>
/// (pinned, ADR 0005); see <see cref="ICommand{TResponse}"/> for why requests are split into commands and queries.
/// Its handler uses <c>IAtlasReadDb</c>, and the dry-run step of the pipeline lets it pass untouched because it is not an
/// <see cref="ICommandBase"/>.
/// </summary>
/// <typeparam name="TResponse">What the handler returns.</typeparam>
public interface IQuery<out TResponse> : IRequest<TResponse>;
