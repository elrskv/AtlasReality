using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Cards;

/// <summary>
/// The daily cap of the checks as the user sees it (spec B003, criterion 9): a card past the cap is deferred, the cap holds over a
/// restart and over a stop in the middle of a call, and the day that changes gives the cards their room again.
/// </summary>
public sealed class VerificationCapTests(TestDatabase database, CardWorkerCapTwoFactory factory)
    : CardScenario(database, factory), IClassFixture<CardWorkerCapTwoFactory>
{
    private static readonly string[] Stars = ["Свет", "Гравитация", "Время", "Луна", "Вода"];

    [Fact]
    public async Task With_the_cap_at_zero_five_cards_are_deferred_and_nobody_is_asked_for_a_check()
    {
        using var off = new CardOffFactory();
        off.Hooks.Reset();
        off.Hooks.Answer = request => request.Purpose == "card" ? GoodCard() : null;
        using HttpClient client = off.CreateClient();

        foreach (string star in Stars)
        {
            int id = await IdOfAsync(star);
            HttpResponseMessage response = await client.PostAsync($"/api/knowledge/{id}/card", null, Ct);
            WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(response);
            Assert.Equal(CardCheck.Deferred, written.Card!.Check);
        }

        Assert.Equal(0, off.Hooks.CallsOf("verify"));
        Assert.Equal(0, await CountAsync("generation", "purpose = 'verify'"));
    }

    [Fact]
    public async Task With_the_cap_at_two_two_checks_are_made_one_of_them_failing_and_three_cards_are_deferred()
    {
        int calls = 0;
        Hooks.Answer = request => request.Purpose switch
        {
            "card" => GoodCard(),
            "verify" => Interlocked.Increment(ref calls) == 1 ? "это не JSON" : VerifyAnswerJson([], []),
            _ => null,
        };
        int[] ids = await WriteAllAsync(Client);

        await UntilNoCardIsPendingAsync(Client, ids[..2]);

        CardCheck[] first = await ChecksAsync(Client, ids);
        Assert.Equal(2, Hooks.CallsOf("verify"));
        Assert.Equal([CardCheck.Done, CardCheck.Failed], [.. first.Take(2).Order()]);
        Assert.Equal([CardCheck.Deferred, CardCheck.Deferred, CardCheck.Deferred], first[2..]);

        // A service started again in the same day finds the cap full: nobody is asked and every card that is not checked waits.
        using var next = new CardFactory(2);
        CardBoard board = next.Services.GetRequiredService<CardBoard>();
        await UntilScannedAsync(board, ids[0]);
        using HttpClient again = next.CreateClient();
        CardCheck[] after = await ChecksAsync(again, ids);

        Assert.Equal(0, next.Hooks.CallsOf("verify"));
        Assert.Equal(4, after.Count(c => c == CardCheck.Deferred));
        Assert.Equal(1, after.Count(c => c == CardCheck.Done));
    }

    [Fact]
    public async Task A_service_stopped_in_the_middle_of_a_call_keeps_the_count_of_the_day()
    {
        int id = await IdOfAsync("Атом");
        var held = new Gate();
        await using (var running = new CardFactory(1))
        {
            running.Hooks.Reset();
            running.Hooks.Answer = request => request.Purpose == "card" ? GoodCard() : null;
            running.Hooks.AiBefore = (request, ct) => request.Purpose == "verify" ? held.PassAsync(ct) : Task.CompletedTask;
            using HttpClient client = running.CreateClient();
            Assert.True((await client.PostAsync($"/api/knowledge/{id}/card", null, Ct)).IsSuccessStatusCode);
            await held.ReachedAsync();
        }

        using var restarted = new CardFactory(1, worker: false);
        await using (AsyncServiceScope scope = restarted.Services.CreateAsyncScope())
        {
            var rescan = new Atlas.Application.Features.Cards.RescanCards.Command();
            Assert.Equal(0, await scope.ServiceProvider.GetRequiredService<ISender>().Send(rescan, Ct));
        }

        using HttpClient again = restarted.CreateClient();
        Assert.Equal([CardCheck.Deferred], await ChecksAsync(again, [id]));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {id}"));
    }

    // The five cards one after another: the places go to the first two.
    private async Task<int[]> WriteAllAsync(HttpClient client)
    {
        var ids = new List<int>();
        foreach (string star in Stars)
        {
            int id = await IdOfAsync(star);
            Assert.True((await client.PostAsync($"/api/knowledge/{id}/card", null, Ct)).IsSuccessStatusCode);
            ids.Add(id);
        }

        return [.. ids];
    }

    private static async Task UntilNoCardIsPendingAsync(HttpClient client, int[] ids)
    {
        for (int attempt = 0; attempt < 300 && (await ChecksAsync(client, ids)).Contains(CardCheck.Pending); attempt++)
        {
            await Task.Delay(50, Ct);
        }
    }

    private static async Task UntilScannedAsync(CardBoard board, int id)
    {
        for (int attempt = 0; attempt < 300 && !board.Read(id).Scanned; attempt++)
        {
            await Task.Delay(50, Ct);
        }

        Assert.True(board.Read(id).Scanned, "the service did not scan the cards");
    }

    private static async Task<CardCheck[]> ChecksAsync(HttpClient client, int[] ids)
    {
        var checks = new List<CardCheck>();
        foreach (int id in ids)
        {
            checks.Add((await ReadAsync<KnowledgeView>(await client.GetAsync($"/api/knowledge/{id}", Ct))).Card!.Check);
        }

        return [.. checks];
    }
}
