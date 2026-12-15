using System.Net;
using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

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

    [Fact]
    public async Task A_check_whose_AI_runs_out_of_time_is_failed_and_leaves_only_the_row_of_the_attempt()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        await WriteCardAsync(light);
        Hooks.AiBefore = (request, _) => request.Purpose == "verify" ? throw new AiTimeoutException() : Task.CompletedTask;

        await VerifyAsync(light);

        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(light));
        Assert.Equal(CardCheck.Failed, read.Card!.Check);
        Assert.Equal(Verification.AiCreated, read.Card.Verification);
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {light} AND raw_output IS NULL"));
    }

    [Fact]
    public async Task A_service_stopped_in_the_middle_of_a_check_leaves_no_failed_state_and_the_card_is_queued_after_the_start()
    {
        int water = await IdOfAsync("Вода");
        var held = new Gate();
        await using (var running = new CardWorkerFactory())
        {
            running.Hooks.Reset();
            running.Hooks.Answer = request => request.Purpose == "card" ? GoodCard() : null;
            running.Hooks.AiBefore = (request, ct) => request.Purpose == "verify" ? held.PassAsync(ct) : Task.CompletedTask;
            using HttpClient client = running.CreateClient();
            Assert.True((await client.PostAsync($"/api/knowledge/{water}/card", null, Ct)).IsSuccessStatusCode);
            await held.ReachedAsync();
        }

        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {water} AND raw_output IS NULL"));
        Assert.Equal(1, await CountAsync("description", $"knowledge_id = {water}"));
        using var restarted = new CardFactory(20, worker: false);
        await using (AsyncServiceScope scope = restarted.Services.CreateAsyncScope())
        {
            var rescan = new Atlas.Application.Features.Cards.RescanCards.Command();
            Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<ISender>().Send(rescan, Ct));
        }

        using HttpClient again = restarted.CreateClient();
        KnowledgeView read = await ReadAsync<KnowledgeView>(await again.GetAsync($"/api/knowledge/{water}", Ct));
        Assert.Equal(CardCheck.Pending, read.Card!.Check);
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
