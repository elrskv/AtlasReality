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
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (request is not ICommandBase || !mode.IsDry)
            return await next(cancellationToken);
        try
        {
            return await next(cancellationToken);
        }
        finally
        {
            foreach (var scope in scopes)
                await scope.RollBackAsync(CancellationToken.None);
        }
    }
}
