using Atlas.Application.Common.Persistence;

namespace Atlas.Infrastructure.Persistence;

/// <summary>A write transaction on the write context; in a dry run it is the one <see cref="DryRunInterceptor"/> rolls back.</summary>
internal sealed class WriteTransactions(AtlasDbContext db, DryRunInterceptor interceptor) : IWriteTransactions
{
    /// <inheritdoc />
    public async Task<IWriteTransaction> BeginAsync(CancellationToken ct) =>
        new WriteTransaction(db, await interceptor.BeginAsync(db, ct));
}
