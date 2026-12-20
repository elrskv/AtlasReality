using System.Net;
using Atlas.Application.Common.Ai;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Features;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// Two requests for one knowledge while links are searched for, or a card is written (spec B004, criterion 4): one lock, so at most one
/// of the two signs of work is true in any answer.
/// </summary>
public sealed class LinksRaceTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private readonly Gate _held = new();

    [Fact]
    public async Task While_the_AI_looks_for_links_a_second_request_is_refused_and_the_reading_says_so_and_after_both_signs_are_false()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        Hooks.AiBefore = HoldTheAi;

        Task<HttpResponseMessage> proposing = ProposeAsync(star);
        await _held.ReachedAsync();
        HttpResponseMessage second = await ProposeAsync(star);
        KnowledgeView during = await ReadKnowledgeAsync(star);
        _held.Open();
        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await proposing);
        KnowledgeView after = await ReadKnowledgeAsync(star);

        await Expect.AssertAsync(
            second, HttpStatusCode.Conflict, "links-in-progress", "Связи ещё ищутся", "Для этого знания ещё ищутся связи.");
        Assert.True(during.LinksWriting);
        Assert.False(during.CardWriting);
        Assert.Empty(during.Ways);
        Assert.False(written.LinksWriting || written.CardWriting);
        Assert.False(after.LinksWriting || after.CardWriting);
        Assert.Equal(4, after.Ways.Count);
        Assert.Equal(1, Hooks.CallsOf("links"));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'links' AND knowledge_id = {star}"));
    }

    [Fact]
    public async Task While_links_are_searched_for_the_card_and_the_more_are_refused_with_links_in_progress()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        Hooks.AiBefore = HoldTheAi;

        Task<HttpResponseMessage> proposing = ProposeAsync(star);
        await _held.ReachedAsync();
        HttpResponseMessage card = await WriteCardAsync(star);
        HttpResponseMessage more = await Client.PostAsync($"/api/knowledge/{star}/card/more", null, Ct);
        _held.Open();
        await ReadAsync<WrittenKnowledgeView>(await proposing);

        await Expect.AssertAsync(card, HttpStatusCode.Conflict, "links-in-progress", "Связи ещё ищутся", Expect.Any);
        await Expect.AssertAsync(more, HttpStatusCode.Conflict, "links-in-progress", "Связи ещё ищутся", Expect.Any);
        Assert.Equal(0, Hooks.CallsOf("card"));
    }

    [Fact]
    public async Task While_a_card_is_written_a_request_for_links_is_refused_with_card_in_progress()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        Hooks.AiBefore = HoldTheAi;

        Task<HttpResponseMessage> writing = WriteCardAsync(light);
        await _held.ReachedAsync();
        HttpResponseMessage proposed = await ProposeAsync(light);
        KnowledgeView during = await ReadKnowledgeAsync(light);
        _held.Open();
        await ReadAsync<WrittenKnowledgeView>(await writing);

        await Expect.AssertAsync(
            proposed, HttpStatusCode.Conflict, "card-in-progress", "Карточка ещё пишется", "Карточка этого знания ещё пишется.");
        Assert.True(during.CardWriting);
        Assert.False(during.LinksWriting);
        Assert.Equal(0, Hooks.CallsOf("links"));
    }

    private Task HoldTheAi(AiRequest request, CancellationToken ct) => _held.PassAsync(ct);
}
