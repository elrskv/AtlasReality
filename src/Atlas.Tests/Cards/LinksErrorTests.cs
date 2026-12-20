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

        await Expect.AssertAsync(
            response, HttpStatusCode.BadGateway, "ai-unavailable", "ИИ недоступен", "Не удалось запустить команду claude.");
        Assert.Equal(1, Hooks.CallsOf("links"));
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.False((await ReadKnowledgeAsync(star)).LinksWriting);

        Hooks.AiBefore = null;
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        Assert.Equal(HttpStatusCode.OK, (await ProposeAsync(star)).StatusCode);
    }

    // The AI is asked while the clock of the service runs the 190 seconds out: the token of the limit is cancelled when it answers.
    private Task RunOutOfTime(Atlas.Application.Common.Ai.AiRequest request, CancellationToken ct)
    {
        factory.Clock.Advance(TimeSpan.FromSeconds(190));
        ct.ThrowIfCancellationRequested();
        return Task.CompletedTask;
    }
}
