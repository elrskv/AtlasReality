using Atlas.Application.Common.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// The transaction is null in a dry run: it belongs to the interceptor, which rolls it back, so it is never committed here.
/// </summary>
internal sealed class WriteTransaction(AtlasDbContext db, IDbContextTransaction? transaction) : IWriteTransaction
{
    /// <inheritdoc />
    // Raw SQL: EF Core has no API for advisory locks. pg_advisory_xact_lock waits for the lock and releases it at the end of the
    // transaction, so it must run inside the one this object holds (a dry run holds it in the interceptor). The values go as
    // parameters (ExecuteSqlAsync takes an interpolated string), not as text. Kinds: 1 visits, 3 suggestions.
    public async Task LockAsync(int kind, int key, CancellationToken ct) =>
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({kind}, {key})", ct);

    /// <inheritdoc />
    public async Task CommitAsync(CancellationToken ct)
    {
        // Null in a dry run: nothing to commit, the interceptor rolls its transaction back.
        if (transaction is not null)
        {
            await transaction.CommitAsync(ct);
        }
    }

    /// <summary>Disposes the transaction; without a commit this rolls it back.</summary>
    public ValueTask DisposeAsync() => transaction?.DisposeAsync() ?? ValueTask.CompletedTask;
}
