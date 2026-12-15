using System.Text;
using Atlas.Application.Common.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// The transaction is null in a dry run: it belongs to the interceptor, which rolls it back, so it is never committed here.
/// </summary>
/// <param name="db">The write context the transaction belongs to.</param>
/// <param name="transaction">The transaction; null in a dry run.</param>
/// <param name="readId">Reads the id of the transaction on the server; null reads it from <paramref name="db"/> (tests put their
/// own).</param>
internal sealed class WriteTransaction(
    AtlasDbContext db, IDbContextTransaction? transaction, Func<CancellationToken, Task<long>>? readId = null) : IWriteTransaction
{
    /// <summary>The id of the transaction on the server, the one <c>pg_xact_status</c> takes.</summary>
    /// <param name="db">The write context, inside its transaction.</param>
    /// <param name="ct">Cancels the read.</param>
    internal static Task<long> ReadIdAsync(AtlasDbContext db, CancellationToken ct)
    {
        // Raw SQL: EF Core has no API for it. pg_current_xact_id gives the transaction an id if it has none yet (one that wrote
        // nothing then commits harmlessly); xid8 goes out as text, then bigint (the ids of one server stay far below 2^63).
        FormattableString sql = $"SELECT pg_current_xact_id()::text::bigint AS \"Value\"";
        return db.Database.SqlQuery<long>(sql).SingleAsync(ct);
    }

    /// <inheritdoc />
    // Raw SQL: EF Core has no API for advisory locks. pg_advisory_xact_lock waits for the lock and releases it at the end of the
    // transaction, so it must run inside the one this object holds (a dry run holds it in the interceptor). The values go as
    // parameters (ExecuteSqlAsync takes an interpolated string), not as text. Kinds: see IWriteTransaction.
    public async Task LockAsync(int kind, int key, CancellationToken ct) =>
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({kind}, {key})", ct);

    /// <inheritdoc />
    public async Task LockAllAsync(int kind, IReadOnlyList<int> keys, CancellationToken ct)
    {
        if (keys.Count == 0)
        {
            return;
        }

        // One command of separate statements, taken one after another in the order given: a single SELECT over a list would not
        // promise the order in which the function is evaluated for the rows. {0} is the kind, {1}.. are the keys: placeholders of
        // ExecuteSqlRawAsync, so the values still go as parameters; only the numbers of the placeholders are put into the text.
        var sql = new StringBuilder();
        var values = new List<object> { kind };
        foreach (int key in keys)
        {
            values.Add(key);
            sql.Append(System.Globalization.CultureInfo.InvariantCulture, $"SELECT pg_advisory_xact_lock({{0}}, {{{values.Count - 1}}});");
        }

#pragma warning disable EF1002 // Only the numbers of the placeholders are composed into the text; every value is a parameter.
        await db.Database.ExecuteSqlRawAsync(sql.ToString(), values, ct);
#pragma warning restore EF1002
    }

    /// <inheritdoc />
    public async Task CommitAsync(CancellationToken ct)
    {
        // The deadline holds up to COMMIT in a dry run too, where there is nothing to commit (GPT's check 20261215-183934-diff.json).
        ct.ThrowIfCancellationRequested();
        // Null in a dry run: nothing to commit, the interceptor rolls its transaction back.
        if (transaction is null)
        {
            return;
        }

        // Before COMMIT: if its confirmation is lost, the id is how the caller learns from the server whether it committed (ADR 0010,
        // addendum 3, item 1). A failure here is an ordinary failure: COMMIT was not sent, and disposing rolls the transaction back.
        long id = await (readId ?? (token => ReadIdAsync(db, token)))(ct);
        // The token cancels everything up to COMMIT (B001, clarification 17: the deadline cancels only what has not begun); COMMIT itself
        // is never cancelled - an abandoned commit leaves an outcome nobody knows - so it gets no token.
        ct.ThrowIfCancellationRequested();
        try
        {
            await transaction.CommitAsync(CancellationToken.None);
        }
        catch (Exception exception)
        {
            // Whatever else went wrong at COMMIT, the caller cannot tell whether the rows are stored: the confirmation may be lost after
            // the server has done its part. It reads the database again and decides (spec B001, clarification 17).
            throw new CommitOutcomeUnknownException(id, exception);
        }
    }

    /// <summary>Disposes the transaction; without a commit this rolls it back.</summary>
    public ValueTask DisposeAsync() => transaction?.DisposeAsync() ?? ValueTask.CompletedTask;
}
