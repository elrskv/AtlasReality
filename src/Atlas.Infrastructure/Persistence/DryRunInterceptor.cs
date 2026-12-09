using Atlas.Application.Common.Pipeline;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage;

namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// Dry run of the write context (plan B001, "Пробный прогон"): right before the first write of a dry request it opens a
/// transaction, and <c>DryRunBehavior</c> rolls it back after the handler. The transaction
/// starts after the AI has answered, so it is never held while the AI thinks (backend standard, section 7).
/// </summary>
internal sealed class DryRunInterceptor(WriteMode mode) : SaveChangesInterceptor, IDryRunScope
{
    // The transaction a dry run will roll back; null outside a dry run or before the first write.
    private IDbContextTransaction? _transaction;

    /// <summary>In a dry run, opens the transaction right before the first write unless a handler already did.</summary>
    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        // Opened here, not at the start of the request: the AI has answered by now, and a connection is not held while it thinks.
        if (mode.IsDry && eventData.Context is { Database.CurrentTransaction: null } context)
        {
            _transaction = await context.Database.BeginTransactionAsync(cancellationToken);
        }

        return result;
    }

    /// <summary>
    /// In a dry run, refuses the synchronous save: it would write before a transaction exists, and the rollback would miss it.
    /// </summary>
    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        return mode.IsDry
            ? throw new InvalidOperationException("A dry run writes only through SaveChangesAsync.")
            : result;
    }

    /// <summary>
    /// A transaction a handler needs for more than one statement (a lock, then a write). In a dry run it is the one this
    /// interceptor rolls back, and null comes back: the handler must not commit it. Otherwise the handler commits the one returned.
    /// </summary>
    /// <param name="context">The write context.</param>
    /// <param name="ct">Cancels the opening.</param>
    public async Task<IDbContextTransaction?> BeginAsync(DbContext context, CancellationToken ct)
    {
        if (!mode.IsDry)
        {
            return await context.Database.BeginTransactionAsync(ct);
        }
        // Reuse the one a first write may have opened; the handler gets null so it cannot commit what must be rolled back.
        _transaction ??= await context.Database.BeginTransactionAsync(ct);
        return null;
    }

    /// <inheritdoc />
    public async Task RollBackAsync(CancellationToken ct)
    {
        if (_transaction is null)
        {
            return;
        }

        await _transaction.RollbackAsync(ct);
        await _transaction.DisposeAsync();
        _transaction = null;
    }
}
