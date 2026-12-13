using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Readers;
using Atlas.Infrastructure.Settings;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// Plan B003, decision 4 (phase 0a): a read context built on the connection and the transaction of the write context sees what the
/// write context has saved but not committed, and still reads the draft. Everything is rolled back at the end: no row stays.
/// </summary>
public sealed class WrittenReadSpikeTests(TestDatabase database)
{
    [Fact]
    public async Task A_read_context_on_the_writers_transaction_sees_uncommitted_rows_and_the_draft()
    {
        CancellationToken ct = TestContext.Current.CancellationToken;
        await using NpgsqlConnection connection = await database.OpenAsync(ct);
        DbContextOptions<AtlasDbContext> writeOptions =
            new DbContextOptionsBuilder<AtlasDbContext>().UseNpgsql(connection).UseSnakeCaseNamingConvention().Options;
        DbContextOptions<AtlasReadDbContext> readOptions =
            new DbContextOptionsBuilder<AtlasReadDbContext>().UseNpgsql(connection).UseSnakeCaseNamingConvention().Options;
        await using var write = new AtlasDbContext(writeOptions);
        await using IDbContextTransaction transaction = await write.Database.BeginTransactionAsync(ct);

        var knowledge = new Knowledge { Title = "Spike: unwritten card", Origin = KnowledgeOrigin.Ai };
        var generation = new Generation { Purpose = GenerationPurpose.Card, Model = "spike", PromptVersion = "spike-1" };
        write.Add(knowledge);
        write.Add(generation);
        await write.SaveChangesAsync(ct);
        write.Add(new Description { KnowledgeId = knowledge.Id, GenerationId = generation.Id, Body = "spike body", IsCurrent = true });
        await write.SaveChangesAsync(ct);

        await using var read = new AtlasReadDbContext(readOptions);
        await read.Database.UseTransactionAsync(transaction.GetDbTransaction(), ct);

        // The rows of the writer are not committed: a context of its own connection does not see them, the one on the transaction does.
        Assert.Equal("Spike: unwritten card", await read.Knowledge.Where(k => k.Id == knowledge.Id).Select(k => k.Title).SingleAsync(ct));
        Assert.Equal("spike body", await read.Descriptions.Where(d => d.KnowledgeId == knowledge.Id).Select(d => d.Body).SingleAsync(ct));
        Assert.True(await read.Candidates.AnyAsync(ct), "the draft is read through the same connection");
        using var board = new CardBoard(TimeProvider.System);
        var reader = new KnowledgeReader(read, new CardReader(), board, Options.Create(new AtlasOptions()));
        // Not ReadAsync: it opens a transaction of its own, and the context already stands in the writer's one (T26 builds on this)
        KnowledgeReader.Head? head = await reader.FollowMergesAsync(knowledge.Id, ct);
        KnowledgeReader.Snapshot snapshot = await reader.ReadCoreAsync(head!, exceptGeneration: null, ct);
        KnowledgeView view = reader.Assemble(snapshot, board.Read(knowledge.Id));
        Assert.Equal("spike body", view.Card?.Description);

        await using NpgsqlConnection other = await database.OpenAsync(ct);
        await using var count = new NpgsqlCommand("SELECT count(*) FROM atlas.knowledge WHERE title = 'Spike: unwritten card'", other);
        Assert.Equal(0L, await count.ExecuteScalarAsync(ct));

        await transaction.RollbackAsync(ct);
    }
}
