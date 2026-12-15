using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Readers;
using Atlas.Infrastructure.Settings;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Atlas.Tests.Features;

/// <summary>The reading agrees with itself (spec B003, "Чтение согласовано"; criterion 5): marks before and after the snapshot.</summary>
public sealed class KnowledgeReaderTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task A_change_of_the_marks_between_the_snapshot_and_the_second_reading_repeats_the_reading()
    {
        int light = await IdOfAsync("Свет");
        int version = await AddServiceCardAsync(light);
        CardBoard board = Factory.Services.GetRequiredService<CardBoard>();
        var marks = new MovingMarks(board, light, version, changeOnReads: [2]);

        KnowledgeView? view = await ReadAsync(marks, light);

        // Read 1 and 2 around the first snapshot (the change lands in 2); 3 and 4 around the second, which sees the new state
        Assert.Equal(4, marks.Reads);
        Assert.Equal(CardCheck.Pending, view?.Card?.Check);
        board.Withdraw(light, version);
    }

    [Fact]
    public async Task A_reading_that_keeps_changing_stops_after_three_snapshots()
    {
        int light = await IdOfAsync("Свет");
        int version = await AddServiceCardAsync(light);
        CardBoard board = Factory.Services.GetRequiredService<CardBoard>();
        var marks = new MovingMarks(board, light, version, changeOnReads: [2, 4, 6]);

        KnowledgeView? view = await ReadAsync(marks, light);

        Assert.Equal(6, marks.Reads);
        Assert.NotNull(view?.Card);
        board.Withdraw(light, version);
    }

    [Fact]
    public async Task A_last_snapshot_that_may_not_see_a_finished_write_still_reports_the_card_as_being_written()
    {
        int light = await IdOfAsync("Свет");
        await AddServiceCardAsync(light);
        // Every snapshot is surrounded by a counter that moved: before it the card is being written, after it the write is done
        var marks = new FinishingWriteMarks();

        KnowledgeView? view = await ReadAsync(marks, light);

        Assert.Equal(6, marks.Reads);
        Assert.True(view?.CardWriting);
    }

    [Fact]
    public async Task A_quiet_reading_takes_one_snapshot_and_shows_the_eight_seconds_before_enough_cards_are_written()
    {
        int light = await IdOfAsync("Свет");
        await AddServiceCardAsync(light);
        var marks = new MovingMarks(Factory.Services.GetRequiredService<CardBoard>(), light, 0, changeOnReads: []);

        KnowledgeView? view = await ReadAsync(marks, light);

        Assert.Equal(2, marks.Reads);
        Assert.Equal(8, view?.CardWritingP50Seconds);
    }

    private async Task<KnowledgeView?> ReadAsync(ICardMarks marks, int id)
    {
        using IServiceScope scope = Factory.Services.CreateScope();
        AtlasReadDbContext db = scope.ServiceProvider.GetRequiredService<AtlasReadDbContext>();
        IOptions<AtlasOptions> options = scope.ServiceProvider.GetRequiredService<IOptions<AtlasOptions>>();
        return await new KnowledgeReader(db, new CardReader(), marks, options).ReadAsync(id, Ct);
    }

    // A card of the service (a prompt version "product-card-1"); the clean-up removes the rows afterwards. Gives the number of the
    // version of the description.
    private async Task<int> AddServiceCardAsync(int knowledgeId)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand($"""
            WITH g AS (
                INSERT INTO atlas.generation (purpose, model, prompt_version) VALUES ('card', 'test', 'product-card-1') RETURNING id)
            INSERT INTO atlas.description (knowledge_id, generation_id, body) SELECT {knowledgeId}, id, 'test card' FROM g RETURNING id
            """, connection);
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }

    // Odd reads (before a snapshot) say "being written", even reads (after it) say "done"; the counter moves with every read.
    private sealed class FinishingWriteMarks : ICardMarks
    {
        public int Reads { get; private set; }

        public CardMarksSnapshot Read(int id)
        {
            Reads++;
            return new CardMarksSnapshot(Reads, Reads % 2 == 1, new Dictionary<int, CardCheck>(), false);
        }
    }

    // Marks of the real board that change the board while being read: the numbered reads (from 1) leave a new state behind.
    private sealed class MovingMarks(CardBoard board, int knowledgeId, int version, int[] changeOnReads) : ICardMarks
    {
        public int Reads { get; private set; }

        public CardMarksSnapshot Read(int id)
        {
            Reads++;
            if (changeOnReads.Contains(Reads))
            {
                board.Reserve(knowledgeId, version, attemptsToday: 0, cap: 100);
            }

            return board.Read(id);
        }
    }
}
