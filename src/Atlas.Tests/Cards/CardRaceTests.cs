using System.Net;
using System.Text.Json.Nodes;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>Two requests for the card of one knowledge (spec B003, criteria 2 and 5; plan, "Отступления", point 2).</summary>
public sealed class CardRaceTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private readonly Gate _held = new();
    private int _arrivals;

    [Fact]
    public async Task A_request_held_before_the_lock_finds_the_card_that_the_other_wrote_and_asks_nobody()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        Hooks.BeforeCardLock = HoldTheFirstAtTheLock;

        Task<HttpResponseMessage> late = WriteCardAsync(light);
        await _held.ReachedAsync();
        string first = await (await WriteCardAsync(light)).Content.ReadAsStringAsync(Ct);
        _held.Open();
        string second = await (await late).Content.ReadAsStringAsync(Ct);

        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(first), JsonNode.Parse(second)), $"first: {first}\nsecond: {second}");
        Assert.Equal(1, Hooks.CallsOf("card"));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'card' AND knowledge_id = {light}"));
    }

    [Fact]
    public async Task While_the_AI_thinks_a_second_request_is_refused_and_the_reading_says_the_card_is_being_written()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        Hooks.AiBefore = HoldTheAi;

        Task<HttpResponseMessage> writing = WriteCardAsync(light);
        await _held.ReachedAsync();
        HttpResponseMessage second = await WriteCardAsync(light);
        KnowledgeView during = await ReadAsync<KnowledgeView>(await GetAsync(light));
        _held.Open();
        await ReadAsync<KnowledgeView>(await writing);
        KnowledgeView after = await ReadAsync<KnowledgeView>(await GetAsync(light));

        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        Assert.Equal("card-in-progress", await ProblemTypeAsync(second));
        Assert.True(during.CardWriting);
        Assert.Null(during.Card);
        Assert.False(after.CardWriting);
        Assert.NotNull(after.Card);
        Assert.Equal(1, Hooks.CallsOf("card"));
    }

    // The first request to ask for the lock is held there; the second is let through.
    private async Task HoldTheFirstAtTheLock(int knowledgeId, CancellationToken ct)
    {
        if (Interlocked.Increment(ref _arrivals) == 1)
        {
            await _held.PassAsync(ct);
        }
    }

    private Task HoldTheAi(Atlas.Application.Common.Ai.AiRequest request, CancellationToken ct) => _held.PassAsync(ct);
}
