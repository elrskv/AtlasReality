using Atlas.Application.Common.Messaging;
using MediatR;

namespace Atlas.Application.Common.Pipeline;

/// <summary>
/// Dry run of a command: whatever it wrote is rolled back after the handler returns.
/// The write transaction is opened by <c>DryRunInterceptor</c> right before the first write,
/// so it is never held while the AI answers (backend standard, section 7).
/// </summary>
internal sealed class DryRunBehavior<TRequest, TResponse>(WriteMode mode, IEnumerable<IDryRunScope> scopes)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    /// <summary>Runs the handler; for a command in a dry run, rolls back every write scope afterwards, success or failure.</summary>
    /// <param name="request">The command or query being handled.</param>
    /// <param name="next">The rest of the pipeline and the handler.</param>
    /// <param name="cancellationToken">Cancels the handler.</param>
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        // Queries never write, and a normal run keeps its writes: only a command in a dry run is rolled back (section 55).
        if (request is not ICommandBase || !mode.IsDry)
        {
            return await next(cancellationToken);
        }

        try
        {
            return await next(cancellationToken);
        }
        finally
        {
            // In finally: a failed handler must not leave its half-written rows behind either. CancellationToken.None: a cancelled
            // rollback would throw from finally and hide the handler's exception; disposing the context at the end of the scope
            // rolls back anyway.
            foreach (IDryRunScope scope in scopes)
            {
                await scope.RollBackAsync(CancellationToken.None);
            }
        }
    }
}
