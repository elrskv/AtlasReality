using MediatR;

namespace Atlas.Application.Common.Messaging;

/// <summary>
/// A use case that writes to the author's layer (ADR 0002). A thin wrapper over <c>IRequest&lt;TResponse&gt;</c> of
/// MediatR 12.5.0 - pinned to <c>[12.5.0]</c>, the last version under Apache-2.0 (ADR 0005); do not move to 13 or later.
/// <para>
/// Why a wrapper and not <c>IRequest</c> itself: a request here is either a command or a query, and two things depend on it.
/// The dry-run step of the pipeline (<c>DryRunBehavior</c>, section 55) rolls back only requests marked as commands
/// (<see cref="ICommandBase"/>); and the handler gets its database entrance by the kind - <c>IAtlasDb</c> (write) in a command,
/// <c>IAtlasReadDb</c> (read, no tracking) in a query (ADR 0002). With a bare <c>IRequest</c> neither could be told.
/// </para>
/// <para>
/// The pipeline (logging, input validation, dry run) is registered in <c>AddAtlasApplication</c> (<c>ApplicationSetup</c>).
/// Endpoints call <c>sender.Send(command)</c>, which is MediatR's <c>ISender</c>.
/// </para>
/// </summary>
/// <typeparam name="TResponse">What the handler returns.</typeparam>
public interface ICommand<out TResponse> : IRequest<TResponse>, ICommandBase;
