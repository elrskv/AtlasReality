using MediatR;

namespace Atlas.Application.Common.Messaging;

/// <summary>
/// A use case that changes state: the database or the session trail (ADR 0002). A thin wrapper over <c>IRequest&lt;TResponse&gt;</c> of
/// MediatR 12.5.0 - pinned to <c>[12.5.0]</c>, the last version under Apache-2.0 (ADR 0005); do not move to 13 or later.
/// <para>
/// The marker tells the pipeline what a dry run rolls back (ADR 0002, <c>DryRunBehavior</c>, section 55). By convention a command
/// handler takes <c>IAtlasDb</c> and a query handler <c>IAtlasReadDb</c> or a reader; the types do not enforce it, review does.
/// </para>
/// <para>
/// The pipeline (logging, input validation, dry run) is registered in <c>AddAtlasApplication</c> (<c>ApplicationSetup</c>).
/// Endpoints call <c>sender.Send(command)</c>, which is MediatR's <c>ISender</c>.
/// </para>
/// </summary>
/// <typeparam name="TResponse">What the handler returns.</typeparam>
public interface ICommand<out TResponse> : IRequest<TResponse>, ICommandBase;
