using Atlas.Application.Features.Cards.Ai;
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

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_proposing_mark_reports_links_writing_and_not_card_writing(bool withCard)
    {
        int light = await IdOfAsync("Свет");
        if (withCard)
        {
            await AddServiceCardAsync(light);
        }

        KnowledgeView? view = await ReadAsync(new TurningMarks((false, true), (false, true)), light);

        Assert.True(view?.LinksWriting);
        Assert.False(view?.CardWriting);
    }

    [Fact]
    public async Task A_last_snapshot_that_saw_a_card_write_turn_into_a_proposal_reports_only_the_proposal()
    {
        var marks = new TurningMarks((true, false), (false, true));

        KnowledgeView? view = await ReadAsync(marks, await IdOfAsync("Свет"));

        Assert.Equal(6, marks.Reads);
        Assert.True(view?.LinksWriting);
        Assert.False(view?.CardWriting);
    }

    [Fact]
    public async Task A_last_snapshot_that_saw_a_proposal_turn_into_a_card_write_reports_only_the_card_write()
    {
        var marks = new TurningMarks((false, true), (true, false));

        KnowledgeView? view = await ReadAsync(marks, await IdOfAsync("Свет"));

        Assert.Equal(6, marks.Reads);
        Assert.True(view?.CardWriting);
        Assert.False(view?.LinksWriting);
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

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(3)]
    [InlineData(8)]
    public async Task A_merge_chain_up_to_the_limit_is_followed_to_its_end_in_one_query(int merges)
    {
        int[] chain = await MergeChainAsync(merges + 1);
        var counter = new CommandCounter();
        await using AtlasReadDbContext db = counter.ReadContext();

        KnowledgeReader.Head? head = await Reader(db).FollowMergesAsync(chain[0], Ct);

        Assert.Equal(chain[^1], head?.Id);
        Assert.Equal(1, counter.Count);
    }

    [Fact]
    public async Task A_merge_chain_longer_than_the_limit_stops_after_eight_merges_in_one_query()
    {
        int[] chain = await MergeChainAsync(12);
        var counter = new CommandCounter();
        await using AtlasReadDbContext db = counter.ReadContext();

        KnowledgeReader.Head? head = await Reader(db).FollowMergesAsync(chain[0], Ct);

        Assert.Equal(chain[8], head?.Id);
        Assert.Equal(1, counter.Count);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    public async Task A_cycle_of_merges_is_cut_by_the_limit_in_one_query(int length)
    {
        // A ring of the given length: every knowledge went into the next one, the last into the first; eight hops from the first.
        int[] ring = await MergeChainAsync(length);
        await ScalarAsync<int>("UPDATE atlas.knowledge SET merged_into_id = $1 WHERE id = $2 RETURNING id", ring[0], ring[^1]);
        var counter = new CommandCounter();
        await using AtlasReadDbContext db = counter.ReadContext();

        KnowledgeReader.Head? head = await Reader(db).FollowMergesAsync(ring[0], Ct);

        Assert.Equal(ring[8 % length], head?.Id);
        Assert.Equal(1, counter.Count);
    }

    [Fact]
    public async Task A_number_that_is_nobody_reads_as_none_in_one_query()
    {
        var counter = new CommandCounter();
        await using AtlasReadDbContext db = counter.ReadContext();

        KnowledgeReader.Head? head = await Reader(db).FollowMergesAsync(0, Ct);

        Assert.Null(head);
        Assert.Equal(1, counter.Count);
    }

    [Fact]
    public async Task Reading_through_a_chain_of_merges_costs_no_more_queries_than_reading_the_star_itself()
    {
        int light = await IdOfAsync("Свет");
        int[] chain = await MergeChainAsync(7, into: light);
        var direct = new CommandCounter();
        var through = new CommandCounter();
        KnowledgeView? straight;
        KnowledgeView? merged;
        await using (AtlasReadDbContext db = direct.ReadContext())
        {
            straight = await Reader(db).ReadAsync(light, Ct);
        }

        await using (AtlasReadDbContext db = through.ReadContext())
        {
            merged = await Reader(db).ReadAsync(chain[0], Ct);
        }

        Assert.Equal(light, merged?.Id);
        Assert.Equal(straight?.Name, merged?.Name);
        Assert.Equal(direct.Count, through.Count);
    }

    // The knowledge rows of a chain: each went into the next; the last one into <paramref name="into"/>, or into nothing.
    private async Task<int[]> MergeChainAsync(int length, int? into = null)
    {
        string tag = Guid.NewGuid().ToString("N");
        int[] ids = new int[length];
        int? next = into;
        for (int i = length - 1; i >= 0; i--)
        {
            ids[i] = await ScalarAsync<int>(
                "INSERT INTO atlas.knowledge (title, origin, merged_into_id) VALUES ($1, 'ai', $2) RETURNING id",
                $"Цепь{tag}{i}",
                next);
            next = ids[i];
        }

        return ids;
    }

    private KnowledgeReader Reader(AtlasReadDbContext db) =>
        new(db, new CardReader(), new QuietMarks(), Factory.Services.GetRequiredService<IOptions<AtlasOptions>>());

    private async Task<KnowledgeView?> ReadAsync(ICardMarks marks, int id)
    {
        using IServiceScope scope = Factory.Services.CreateScope();
        AtlasReadDbContext db = scope.ServiceProvider.GetRequiredService<AtlasReadDbContext>();
        IOptions<AtlasOptions> options = scope.ServiceProvider.GetRequiredService<IOptions<AtlasOptions>>();
        return await new KnowledgeReader(db, new CardReader(), marks, options).ReadAsync(id, Ct);
    }

    // A card of the service (the current prompt version); the clean-up removes the rows afterwards. Gives the number of the
    // version of the description.
    private async Task<int> AddServiceCardAsync(int knowledgeId)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand($"""
            WITH g AS (
                INSERT INTO atlas.generation (purpose, model, prompt_version) VALUES ('card', 'test', '{CardPrompt.Version}') RETURNING id)
            INSERT INTO atlas.description (knowledge_id, generation_id, body) SELECT {knowledgeId}, id, 'test card' FROM g RETURNING id
            """, connection);
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }

    // Marks that never change: one snapshot per reading.
    private sealed class QuietMarks : ICardMarks
    {
        public CardMarksSnapshot Read(int id) => new(0, false, false, new Dictionary<int, CardCheck>(), false);
    }

    // Odd reads (before a snapshot) say "being written", even reads (after it) say "done"; the counter moves with every read.
    private sealed class FinishingWriteMarks : ICardMarks
    {
        public int Reads { get; private set; }

        public CardMarksSnapshot Read(int id)
        {
            Reads++;
            return new CardMarksSnapshot(Reads, Reads % 2 == 1, false, new Dictionary<int, CardCheck>(), false);
        }
    }

    // The counter moves with every read; odd reads (before a snapshot) show the first state, even reads (after it) show the second.
    private sealed class TurningMarks((bool Writing, bool Proposing) first, (bool Writing, bool Proposing) second) : ICardMarks
    {
        public int Reads { get; private set; }

        public CardMarksSnapshot Read(int id)
        {
            Reads++;
            (bool writing, bool proposing) = Reads % 2 == 1 ? first : second;
            return new CardMarksSnapshot(Reads, writing, proposing, new Dictionary<int, CardCheck>(), false);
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
