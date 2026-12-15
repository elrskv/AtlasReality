using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// Plan B003, decision 4 (phase 0a, then T26): the reader of the write transaction sees what the write context has saved but not
/// committed, and still reads the draft; the call of a trial run is left out of the median of the writing time. Everything is rolled
/// back at the end: no row stays.
/// </summary>
public sealed class WrittenReadSpikeTests(TestDatabase database, AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_reader_of_the_write_sees_uncommitted_rows_and_the_draft()
    {
        await using AsyncServiceScope scope = factory.Services.CreateAsyncScope();
        IAtlasDb write = scope.ServiceProvider.GetRequiredService<IAtlasDb>();
        await using IWriteTransaction transaction = await scope.ServiceProvider.GetRequiredService<IWriteTransactions>().BeginAsync(Ct);
        var knowledge = new Knowledge { Title = "Spike: unwritten card", Origin = KnowledgeOrigin.Ai };
        var generation = new Generation { Purpose = GenerationPurpose.Card, Model = "spike", PromptVersion = "spike-1" };
        write.Knowledge.Add(knowledge);
        write.Generations.Add(generation);
        await write.SaveChangesAsync(Ct);
        write.Descriptions.Add(
            new Description { KnowledgeId = knowledge.Id, GenerationId = generation.Id, Body = "spike body", IsCurrent = true });
        await write.SaveChangesAsync(Ct);

        KnowledgeView view = await scope.ServiceProvider.GetRequiredService<IWrittenKnowledgeReader>().ReadAsync(knowledge.Id, null, Ct);

        // The rows of the writer are not committed: a connection of its own does not see them, the reader on the transaction does.
        Assert.Equal("spike body", view.Card?.Description);
        Assert.Equal("Spike: unwritten card", view.Name);
        await using NpgsqlConnection other = await database.OpenAsync(Ct);
        await using var count = new NpgsqlCommand("SELECT count(*) FROM atlas.knowledge WHERE title = 'Spike: unwritten card'", other);
        Assert.Equal(0L, await count.ExecuteScalarAsync(Ct));
    }

    [Fact]
    public async Task The_reader_reads_the_draft_through_the_same_transaction()
    {
        await using AsyncServiceScope scope = factory.Services.CreateAsyncScope();
        IAtlasDb write = scope.ServiceProvider.GetRequiredService<IAtlasDb>();
        await using IWriteTransaction transaction = await scope.ServiceProvider.GetRequiredService<IWriteTransactions>().BeginAsync(Ct);
        int light = await ScalarAsync("SELECT min(id) FROM atlas.knowledge WHERE title = 'Свет'");
        write.Generations.Add(new Generation { Purpose = GenerationPurpose.Card, Model = "spike", PromptVersion = "spike-1" });
        await write.SaveChangesAsync(Ct);

        KnowledgeView view = await scope.ServiceProvider.GetRequiredService<IWrittenKnowledgeReader>().ReadAsync(light, null, Ct);

        Assert.Equal("Свет", view.Name);
        Assert.False(string.IsNullOrWhiteSpace(view.ArticleStart));
        Assert.NotEmpty(view.Ways);
    }

    [Fact]
    public async Task The_excepted_call_does_not_enter_the_median_of_the_writing_time()
    {
        await using AsyncServiceScope scope = factory.Services.CreateAsyncScope();
        IAtlasDb write = scope.ServiceProvider.GetRequiredService<IAtlasDb>();
        await using IWriteTransaction transaction = await scope.ServiceProvider.GetRequiredService<IWriteTransactions>().BeginAsync(Ct);
        int light = await ScalarAsync("SELECT min(id) FROM atlas.knowledge WHERE title = 'Свет'");
        foreach (int ms in new[] { 1000, 2000, 3000, 4000, 5000 })
        {
            write.Generations.Add(Card(ms));
        }

        Generation own = Card(100000);
        write.Generations.Add(own);
        await write.SaveChangesAsync(Ct);
        IWrittenKnowledgeReader reader = scope.ServiceProvider.GetRequiredService<IWrittenKnowledgeReader>();

        KnowledgeView with = await reader.ReadAsync(light, null, Ct);
        KnowledgeView without = await reader.ReadAsync(light, own.Id, Ct);

        // Six rows [1, 2, 3, 4, 5, 100] have the median 3.5; the five without the call of the trial run, 3.
        Assert.Equal(3.5, with.CardWritingP50Seconds);
        Assert.Equal(3.0, without.CardWritingP50Seconds);
    }

    [Fact]
    public async Task A_read_with_no_open_transaction_is_refused()
    {
        await using AsyncServiceScope scope = factory.Services.CreateAsyncScope();

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => scope.ServiceProvider.GetRequiredService<IWrittenKnowledgeReader>().ReadAsync(1, null, Ct));
    }

    private static Generation Card(int milliseconds)
    {
        return new Generation
        {
            Purpose = GenerationPurpose.Card,
            Model = "spike",
            PromptVersion = PromptVersions.Service + "card-1",
            DurationMs = milliseconds,
        };
    }

    private async Task<int> ScalarAsync(string sql)
    {
        await using NpgsqlConnection connection = await database.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(sql, connection);
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }
}
