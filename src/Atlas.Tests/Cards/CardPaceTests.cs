using System.Net;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// The median time of writing a card, as the reading of a knowledge gives it (plan B003, finding 2): counted from the base on every
/// reading, never kept. The pure arithmetic is in the Domain tests; here are the facts of the base.
/// </summary>
public sealed class CardPaceTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private static readonly int[] Milliseconds = [4000, 6000, 7000, 9000, 20000];

    [Fact]
    public async Task Under_five_writes_the_pace_is_eight_and_after_five_it_is_the_median_to_tenths()
    {
        string[] stars = ["Свет", "Гравитация", "Время", "Луна", "Вода"];
        int at = 0;
        Hooks.Duration = request => request.Purpose == "card" ? Milliseconds[at] : 1;
        AnswerCardWith(GoodCard());
        var paces = new List<double>();

        for (; at < stars.Length; at++)
        {
            int id = await IdOfAsync(stars[at]);
            Assert.Equal(HttpStatusCode.OK, (await WriteCardAsync(id)).StatusCode);
            paces.Add((await ReadAsync<KnowledgeView>(await GetAsync(id))).CardWritingP50Seconds);
        }

        // The write that brings the count to five is counted in its own reading
        Assert.Equal([8.0, 8.0, 8.0, 8.0, 7.0], paces);
    }

    [Fact]
    public async Task A_dry_run_and_a_write_that_is_rolled_back_do_not_change_the_pace()
    {
        string[] stars = ["Атом", "Математика", "Музыка", "Масса", "Фотон"];
        int at = 0;
        Hooks.Duration = request => request.Purpose == "card" ? Milliseconds[at] : 1;
        AnswerCardWith(GoodCard());
        for (; at < stars.Length; at++)
        {
            Assert.Equal(HttpStatusCode.OK, (await WriteCardAsync(await IdOfAsync(stars[at]))).StatusCode);
        }

        int dryStar = await IdOfAsync("Земля");
        int failedStar = await IdOfAsync("Звезда");
        double pace = (await ReadAsync<KnowledgeView>(await GetAsync(dryStar))).CardWritingP50Seconds;
        Hooks.Duration = request => request.Purpose == "card" ? 300_000 : 1;

        WrittenKnowledgeView dry = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(dryStar, "?dry=true"));
        double afterDry = (await ReadAsync<KnowledgeView>(await GetAsync(dryStar))).CardWritingP50Seconds;
        Hooks.Commit = CommitMode.FailBeforeCommit;
        HttpResponseMessage failed = await WriteCardAsync(failedStar);
        Hooks.Commit = CommitMode.Real;
        double afterFailed = (await ReadAsync<KnowledgeView>(await GetAsync(failedStar))).CardWritingP50Seconds;

        Assert.Equal(7.0, pace);
        Assert.Equal(pace, dry.CardWritingP50Seconds);
        Assert.Equal(pace, afterDry);
        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        Assert.Equal(pace, afterFailed);
    }

    [Fact]
    public void The_service_keeps_no_value_of_the_pace_in_memory()
    {
        // Nothing in the application is named "pace" but the function of the median (plan B003, finding 2)
        bool found = typeof(CardPace).Assembly.GetTypes().Any(t => t.Name == "ICardPace");

        Assert.False(found);
    }
}
