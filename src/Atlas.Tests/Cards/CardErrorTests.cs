using System.Net;
using Atlas.Application.Common.Ai;
using Atlas.Tests.Features;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>What goes wrong in writing a card (spec B003, criterion 10): the code, the Russian text, and nothing written.</summary>
public sealed class CardErrorTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task An_unknown_knowledge_is_not_found()
    {
        HttpResponseMessage response = await WriteCardAsync(2_000_000_000);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Знания 2000000000 нет.");
    }

    [Fact]
    public async Task The_limit_of_the_whole_write_ends_it_with_ai_timeout_and_nothing_stays()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        Hooks.AiBefore = PassTheLimit;
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await WriteCardAsync(light);

        await Expect.AssertAsync(
            response, HttpStatusCode.GatewayTimeout, "ai-timeout", "ИИ не ответил вовремя", "Ответ не успел прийти вовремя.");
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task An_answer_without_a_usable_link_is_a_bad_answer_and_nothing_stays()
    {
        int light = await IdOfAsync(Star);
        // Every link points at the star itself, so none is left after the choice
        AnswerCardWith(CardAnswer("Свет — это [[Фотон|фотоны]].", (Star, "structure", "самосвязь", "Сам с собой.")));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await WriteCardAsync(light);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadGateway, "ai-bad-answer", "ИИ ответил не по форме", "В ответе ИИ нет ни одной годной связи.");
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task An_answer_that_is_not_a_card_is_a_bad_answer()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith("Не знаю, что сказать.");

        HttpResponseMessage response = await WriteCardAsync(light);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("ai-bad-answer", await ProblemTypeAsync(response));
    }

    // The AI "thinks" for longer than the whole write may take: the clock of the service moves past 190 seconds.
    private Task PassTheLimit(AiRequest request, CancellationToken ct)
    {
        factory.Clock.Advance(TimeSpan.FromSeconds(191));
        return Task.CompletedTask;
    }
}
