using System.Net;
using Atlas.Application.Common.Errors;
using Atlas.Tests.Features;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>What the request for links does when it fails (spec B004, criterion 5): the code, and not a row more.</summary>
public sealed class LinksErrorTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task The_limit_of_190_seconds_is_a_504_and_no_row_is_added()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        Hooks.AiBefore = RunOutOfTime;

        HttpResponseMessage response = await ProposeAsync(star);

        await Expect.AssertAsync(
            response, HttpStatusCode.GatewayTimeout, "ai-timeout", "ИИ не ответил вовремя", "Ответ не успел прийти вовремя.");
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.False((await ReadKnowledgeAsync(star)).LinksWriting);
    }

    [Fact]
    public async Task A_knowledge_that_does_not_exist_is_a_404()
    {
        HttpResponseMessage response = await ProposeAsync(999999999);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Знания 999999999 нет.");
        Assert.Equal(0, Hooks.CallsOf("links"));
    }

    [Fact]
    public async Task An_answer_in_a_wrong_form_is_a_502_and_the_repeat_asks_again()
    {
        int star = await StarAsync();
        AnswerLinksWith("слова не по форме");
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await ProposeAsync(star);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("ai-bad-answer", await ProblemTypeAsync(response));
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.False((await ReadKnowledgeAsync(star)).LinksWriting);

        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        Assert.Equal(HttpStatusCode.OK, (await ProposeAsync(star)).StatusCode);
        Assert.Equal(2, Hooks.CallsOf("links"));
    }

    [Fact]
    public async Task An_ai_that_cannot_be_started_is_a_502_ai_unavailable_and_no_row_is_added()
    {
        int star = await StarAsync();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        Hooks.AiBefore = (_, _) => throw new AiUnavailableException(MessageKey.AiCommandNotStarted.With());

        HttpResponseMessage response = await ProposeAsync(star);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("ai-unavailable", await ProblemTypeAsync(response));
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.False((await ReadKnowledgeAsync(star)).LinksWriting);
    }

    // Step 5(3) of the spec: a target the AI names by a knowledge that was merged is the knowledge it went into.
    [Fact]
    public async Task A_target_named_by_a_merged_knowledge_is_the_knowledge_it_went_into()
    {
        int star = await StarAsync();
        int final = await KnowledgeAsync("Итог слияния", "ai");
        string merged = "Слитое " + Guid.NewGuid().ToString("N");
        int gone = await ScalarAsync<int>(
            $"INSERT INTO atlas.knowledge (title, origin, merged_into_id) VALUES ('{merged}', 'ai', {final}) RETURNING id");
        await ScalarAsync<int>(
            $"INSERT INTO atlas.name (knowledge_id, name, norm, source) " +
            $"VALUES ({gone}, '{merged}', atlas.norm('{merged}'), 'ai') RETURNING id");
        AnswerLinksWith(LinksAnswer(
            (merged, "structure", "включает", "Слитое знание."), ("Фотон", "structure", "состоит из", "Два.")));

        HttpResponseMessage response = await ProposeAsync(star);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(1, await CountAsync("link", $"from_id = {star} AND to_id = {final} AND retired_at IS NULL"));
        Assert.Equal(0, await CountAsync("link", $"from_id = {star} AND to_id = {gone}"));
    }

    // The AI is asked while the clock of the service runs the 190 seconds out: the token of the limit is cancelled when it answers.
    private Task RunOutOfTime(Atlas.Application.Common.Ai.AiRequest request, CancellationToken ct)
    {
        factory.Clock.Advance(TimeSpan.FromSeconds(190));
        ct.ThrowIfCancellationRequested();
        return Task.CompletedTask;
    }
}
