using System.Net;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>The daily cap with no room against "check the card again" (spec B003, criterion 9).</summary>
public sealed class RequestVerificationCapTests(TestDatabase database, CardOffFactory factory)
    : CardScenario(database, factory), IClassFixture<CardOffFactory>
{
    [Fact]
    public async Task A_cap_without_room_is_409_verification_cap_and_the_card_stays_deferred()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        await WriteCardAsync(light);
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await Client.PostAsync($"/api/knowledge/{light}/card/verification", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("verification-cap", await ProblemTypeAsync(response));
        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(light));
        Assert.Equal(CardCheck.Deferred, read.Card!.Check);
        Assert.Equal(0, Hooks.CallsOf("verify"));
        Assert.Equal(before, await AtlasRowsAsync());
    }
}
