using System.Data.Common;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Settings;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Readers;

/// <summary>
/// The knowledge as the write transaction of the request sees it. A read context is built on the connection and the transaction of the
/// write context, so it sees the rows the write context has saved and not committed (plan B003, decision 4; the spike of phase 0a). The
/// reading itself is the core of <see cref="KnowledgeReader"/>: the one projection of <c>GET</c>. The marks are read once: the lock of
/// the card is held by this very write, so nothing else moves them.
/// </summary>
internal sealed class WrittenKnowledgeReader(
    AtlasDbContext write, ICardReader cards, ICardMarks marks, IOptions<AtlasOptions> options) : IWrittenKnowledgeReader
{
    /// <inheritdoc />
    public async Task<KnowledgeView> ReadAsync(int id, int? exceptGeneration, CancellationToken ct)
    {
        DbTransaction transaction = write.Database.CurrentTransaction?.GetDbTransaction()
            ?? throw new InvalidOperationException("The knowledge of a write is read inside its transaction, and none is open.");
        DbContextOptions<AtlasReadDbContext> readOptions = new DbContextOptionsBuilder<AtlasReadDbContext>()
            .UseNpgsql(write.Database.GetDbConnection())
            .UseSnakeCaseNamingConvention()
            .UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking)
            .Options;
        await using var read = new AtlasReadDbContext(readOptions);
        await read.Database.UseTransactionAsync(transaction, ct);

        var reader = new KnowledgeReader(read, cards, marks, options);
        // Not ReadAsync: it opens a snapshot of its own, and this context already stands in the transaction of the write.
        KnowledgeReader.Head head = await reader.FollowMergesAsync(id, ct)
            ?? throw new InvalidOperationException($"The knowledge {id} that a write has just written is not there.");
        KnowledgeReader.Snapshot snapshot = await reader.ReadCoreAsync(head, exceptGeneration, ct);
        return reader.Assemble(snapshot, marks.Read(head.Id));
    }
}
