using Atlas.Application.Common.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Atlas.Infrastructure.Persistence;

/// <summary>A write transaction on the write context; in a dry run it is the one <see cref="DryRunInterceptor"/> rolls back.</summary>
internal sealed class WriteTransactions(AtlasDbContext db, DryRunInterceptor interceptor) : IWriteTransactions
{
    public async Task<IWriteTransaction> BeginAsync(CancellationToken ct) =>
        new WriteTransaction(db, await interceptor.BeginAsync(db, ct));

    /// <summary>The transaction is null in a dry run: it belongs to the interceptor, which rolls it back, so it is never committed here.</summary>
    private sealed class WriteTransaction(AtlasDbContext db, IDbContextTransaction? transaction) : IWriteTransaction
    {
        public async Task LockAsync(int kind, int key, CancellationToken ct) =>
            await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({kind}, {key})", ct);

        public async Task CommitAsync(CancellationToken ct)
        {
            if (transaction is not null)
                await transaction.CommitAsync(ct);
        }

        public ValueTask DisposeAsync() => transaction?.DisposeAsync() ?? ValueTask.CompletedTask;
    }
}
