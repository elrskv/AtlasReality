using System.Net;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>An instance that cannot write answers "check the card again" with 409 before it looks at anything (spec B003, K 9).</summary>
public sealed class RequestVerificationOffTests(TestDatabase database, CardForceDryFactory factory)
    : CardScenario(database, factory), IClassFixture<CardForceDryFactory>
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task An_instance_that_cannot_write_is_409_verification_off_even_for_a_knowledge_without_a_card_or_a_number_unknown(
        bool unknown)
    {
        int id = unknown ? int.MaxValue : await IdOfAsync(Star);
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await Client.PostAsync($"/api/knowledge/{id}/card/verification", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("verification-off", await ProblemTypeAsync(response));
        Assert.Equal(0, Hooks.CallsOf("verify"));
        Assert.Equal(before, await AtlasRowsAsync());
    }
}
