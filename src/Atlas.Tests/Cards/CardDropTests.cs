using System.Net;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>A client that leaves while the card is written (spec B003, criteria 11 and 5): the writing goes on and is seen.</summary>
public sealed class CardDropTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_client_that_leaves_while_the_AI_thinks_finds_the_card_written_when_the_AI_answers()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        var gate = new Gate();
        Hooks.AiBefore = (_, ct) => gate.PassAsync(ct);
        using var leave = CancellationTokenSource.CreateLinkedTokenSource(Ct);

        Task<HttpResponseMessage> first = SendWithTokenAsync(light, leave.Token);
        await gate.ReachedAsync();
        await leave.CancelAsync();
        KnowledgeView during = await ReadAsync<KnowledgeView>(await GetAsync(light));
        gate.Open();
        await Task.WhenAny(first);
        KnowledgeView after = await UntilCardAsync(light);

        Assert.True(during.CardWriting);
        Assert.Null(during.Card);
        Assert.False(after.CardWriting);
        Assert.NotNull(after.Card);
        Assert.Equal(1, Hooks.CallsOf("card"));
    }

    [Fact]
    public async Task A_trial_run_does_not_set_the_mark_that_a_card_is_being_written()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        var gate = new Gate();
        Hooks.AiBefore = (_, ct) => gate.PassAsync(ct);

        Task<HttpResponseMessage> trial = WriteCardAsync(light, "?dry=true");
        await gate.ReachedAsync();
        KnowledgeView during = await ReadAsync<KnowledgeView>(await GetAsync(light));
        gate.Open();
        await trial;

        Assert.False(during.CardWriting);
    }

    [Fact]
    public async Task When_the_AI_fails_there_is_no_card_and_the_mark_is_off()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith("Конечно! Вот карточка: свет — это интересно.");

        HttpResponseMessage failed = await WriteCardAsync(light);
        KnowledgeView after = await ReadAsync<KnowledgeView>(await GetAsync(light));

        Assert.Equal(HttpStatusCode.BadGateway, failed.StatusCode);
        Assert.Null(after.Card);
        Assert.False(after.CardWriting);
    }

    private async Task<HttpResponseMessage> SendWithTokenAsync(int id, CancellationToken token) =>
        await Client.PostAsync($"/api/knowledge/{id}/card", null, token);

    private async Task<KnowledgeView> UntilCardAsync(int id)
    {
        for (int attempt = 0; attempt < 100; attempt++)
        {
            KnowledgeView view = await ReadAsync<KnowledgeView>(await GetAsync(id));
            if (view.Card is not null)
            {
                return view;
            }

            await Task.Delay(100, Ct);
        }

        throw new Xunit.Sdk.XunitException($"The card of knowledge {id} was not written");
    }
}
