using System.Net;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>The limit of 190 seconds runs from the acceptance of the request, before anything is read (plan B003, finding 11).</summary>
public sealed class CardDeadlineTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private int _reads;

    [Fact]
    public async Task The_limit_runs_while_the_first_read_of_the_database_is_held()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        Hooks.BeforeRead = MoveTheClockBeforeTheFirstRead;

        HttpResponseMessage response = await WriteCardAsync(light);

        Assert.Equal(HttpStatusCode.GatewayTimeout, response.StatusCode);
        Assert.Equal("ai-timeout", await ProblemTypeAsync(response));
        Assert.Equal(0, Hooks.CallsOf("card"));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    // The first query of the request is held: the clock of the service moves past the limit, then the query goes on.
    private Task MoveTheClockBeforeTheFirstRead(CancellationToken ct)
    {
        if (Interlocked.Increment(ref _reads) == 1)
        {
            factory.Clock.Advance(TimeSpan.FromSeconds(190));
        }

        return Task.CompletedTask;
    }
}
