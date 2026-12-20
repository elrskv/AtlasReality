using System.Net;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>The traces of the probe that a star without a description still holds (spec B004, criterion 7).</summary>
public sealed class LinksTraceTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_trace_is_not_a_way_the_reading_gives_the_ways_of_the_rule_and_the_request_asks_the_AI()
    {
        int star = await StarAsync();
        int trace = await TraceAsync(star);
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));

        KnowledgeView before = await ReadKnowledgeAsync(star);
        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.Empty(before.Ways);
        Assert.Equal(1, Hooks.CallsOf("links"));
        Assert.Equal(4, written.Ways.Count);
        Assert.Equal(1, await CountAsync("link", $"id = {trace} AND retired_at IS NOT NULL"));
    }

    [Fact]
    public async Task The_trace_of_the_same_target_and_kind_is_retired_and_the_new_link_is_written()
    {
        int star = await StarAsync();
        int trace = await TraceAsync(star);
        int target = await ScalarAsync<int>($"SELECT to_id FROM atlas.link WHERE id = {trace}");
        string title = await TitleAsync(target);
        await ScalarAsync<int>(
            $"INSERT INTO atlas.name (knowledge_id, name, norm, source) VALUES ({target}, $1, atlas.norm($1), 'ai') RETURNING id", title);
        string kind = "(SELECT kind_id FROM atlas.link WHERE id = $1)";
        string label = await ScalarAsync<string>($"SELECT label FROM atlas.link_kind WHERE id = {kind}", trace);
        string family = await ScalarAsync<string>(
            $"SELECT f.code FROM atlas.link_family f JOIN atlas.link_kind k ON k.family_id = f.id WHERE k.id = {kind}", trace);
        AnswerLinksWith(LinksAnswer(
            (title, family, label, "Та же цель и тот же вид."),
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов.")));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.Equal(2, written.Ways.Count);
        Assert.Single(written.Ways, w => w.To == target);
        Assert.Equal(1, await CountAsync("link", $"id = {trace} AND retired_at IS NOT NULL"));
        Assert.Equal(2, await LiveLinksAsync(star));
    }

    [Fact]
    public async Task A_commit_that_was_not_made_leaves_the_trace_standing_and_no_call_for_links()
    {
        int star = await StarAsync();
        int trace = await TraceAsync(star);
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        Hooks.Commit = CommitMode.FailBeforeCommit;

        HttpResponseMessage failed = await ProposeAsync(star);

        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        Assert.Equal(1, await CountAsync("link", $"id = {trace} AND retired_at IS NULL"));
        Assert.Equal(0, await CountAsync("generation", $"purpose = 'links' AND knowledge_id = {star}"));
    }
}
