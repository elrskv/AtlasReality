using Atlas.Service.Platform.Pipeline;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage;

namespace Atlas.Service.Data;

/// <summary>
/// Dry run of the write context (plan B001, "Пробный прогон"): right before the first write of a dry request it opens a
/// transaction, and <see cref="DryRunBehavior{TRequest,TResponse}"/> rolls it back after the handler. The transaction
/// starts after the AI has answered, so it is never held while the AI thinks (backend standard, section 7).
/// </summary>
internal sealed class DryRunInterceptor(WriteMode mode) : SaveChangesInterceptor, IDryRunScope
{
    private IDbContextTransaction? _transaction;

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        if (mode.IsDry && eventData.Context is { Database.CurrentTransaction: null } context)
            _transaction = await context.Database.BeginTransactionAsync(cancellationToken);
        return result;
    }

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result) =>
        mode.IsDry
            ? throw new InvalidOperationException("A dry run writes only through SaveChangesAsync.")
            : result;

    /// <summary>
    /// A transaction a handler needs for more than one statement (a lock, then a write). In a dry run it is the one this
    /// interceptor rolls back, and null comes back: the handler must not commit it. Otherwise the handler commits the one returned.
    /// </summary>
    public async Task<IDbContextTransaction?> BeginAsync(DbContext context, CancellationToken ct)
    {
        if (!mode.IsDry)
            return await context.Database.BeginTransactionAsync(ct);
        _transaction ??= await context.Database.BeginTransactionAsync(ct);
        return null;
    }

    public async Task RollBackAsync(CancellationToken ct)
    {
        if (_transaction is null)
            return;
        await _transaction.RollbackAsync(ct);
        await _transaction.DisposeAsync();
        _transaction = null;
    }
}
