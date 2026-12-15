using System.Net;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Cards;

/// <summary>
/// The recorded answers <c>card-more-*</c> through the service as they are, the clock moved by the test (spec B003, criterion 12;
/// plan, "Записанные ответы"). The card comes from <c>card-any</c>; no background part runs, so nothing is checked meanwhile.
/// </summary>
public sealed class MoreReplayTests(TestDatabase database, ReplayClockFactory factory)
    : ScenarioTest(database, factory), IClassFixture<ReplayClockFactory>
{
    [Fact]
    public async Task The_recorded_long_paragraph_is_cut_to_the_card_and_the_recorded_answer_gives_no_link()
    {
        int literature = await IdOfAsync("Литература");
        WrittenKnowledgeView first = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(literature));

        WrittenKnowledgeView more = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(literature));

        string[] parts = more.Card!.Description.Split("\n\n");
        Assert.Equal(2, parts.Length);
        Assert.True(parts[1].Length <= first.Card!.Description.Length);
        Assert.EndsWith(".", parts[1], StringComparison.Ordinal);
        Assert.Equal(first.Card.Links.Count, more.Card.Links.Count);
        Assert.True(more.Card.Extended);
    }

    [Fact]
    public async Task The_recorded_answer_for_any_star_adds_a_paragraph_and_a_way()
    {
        int school = await IdOfAsync("Школа");
        WrittenKnowledgeView first = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(school));

        WrittenKnowledgeView more = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(school));

        Assert.True(more.Card!.Extended);
        Assert.Equal(first.Card!.Links.Count + 1, more.Card.Links.Count);
        Assert.Equal(2, more.Card.Description.Split("\n\n").Length);
    }

    [Fact]
    public async Task The_slow_recorded_answer_keeps_the_card_writing_for_twenty_seconds_and_then_extends_it()
    {
        int city = await IdOfAsync("Урбанизация");
        await WriteCardAsync(city);
        int timers = factory.Clock.CreatedTimers;

        Task<HttpResponseMessage> writing = MoreAsync(city);
        await WaitForTimersAsync(timers + 2);
        KnowledgeView during = await ReadAsync<KnowledgeView>(await Client.GetAsync($"/api/knowledge/{city}", Ct));
        factory.Clock.Advance(TimeSpan.FromSeconds(20));
        WrittenKnowledgeView done = await ReadAsync<WrittenKnowledgeView>(await writing);

        Assert.True(during.CardWriting);
        Assert.False(during.Card!.Extended);
        Assert.True(done.Card!.Extended);
    }

    [Fact]
    public async Task The_broken_recorded_answer_keeps_the_card_writing_and_ends_in_a_bad_answer_with_the_card_as_it_was()
    {
        int reef = await IdOfAsync("Большой Барьерный риф");
        WrittenKnowledgeView first = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(reef));
        int timers = factory.Clock.CreatedTimers;

        Task<HttpResponseMessage> writing = MoreAsync(reef);
        await WaitForTimersAsync(timers + 2);
        KnowledgeView during = await ReadAsync<KnowledgeView>(await Client.GetAsync($"/api/knowledge/{reef}", Ct));
        factory.Clock.Advance(TimeSpan.FromSeconds(20));
        HttpResponseMessage response = await writing;

        Assert.True(during.CardWriting);
        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        KnowledgeView after = await ReadAsync<KnowledgeView>(await Client.GetAsync($"/api/knowledge/{reef}", Ct));
        Assert.False(after.CardWriting);
        Assert.False(after.Card!.Extended);
        Assert.Equal(first.Card!.Description, after.Card.Description);
    }

    private Task<HttpResponseMessage> WriteCardAsync(int id) => Client.PostAsync($"/api/knowledge/{id}/card", null, Ct);

    private Task<HttpResponseMessage> MoreAsync(int id) => Client.PostAsync($"/api/knowledge/{id}/card/more", null, Ct);

    // The gateway has made the timers of its wait (the limit and the delay of the file) before the test moves the clock.
    private async Task WaitForTimersAsync(int count)
    {
        for (int i = 0; i < 500 && factory.Clock.CreatedTimers < count; i++)
        {
            await Task.Delay(10, Ct);
        }

        Assert.True(factory.Clock.CreatedTimers >= count, "the write did not start its waits");
    }
}
