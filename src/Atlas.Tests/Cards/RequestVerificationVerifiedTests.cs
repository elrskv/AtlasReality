using System.Net;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using RequestHandler = Atlas.Application.Features.Cards.RequestVerification.Handler;
using RequestCommand = Atlas.Application.Features.Cards.RequestVerification.Command;
using VerifyCommand = Atlas.Application.Features.Cards.VerifyCard.Command;

namespace Atlas.Tests.Cards;

/// <summary>
/// "Check the card again" that read the card while a check was about to commit (GPT, fifth diff check): the check commits
/// <c>ai_verified</c> between the read and the board, and the answer is 200 "already checked", with room in the cap or without it. And a
/// request that keeps meeting newer versions keeps reading until the board decides; it never gives up with 409.
/// </summary>
public sealed class RequestVerificationVerifiedTests(TestDatabase database, CardOffFactory factory)
    : CardScenario(database, factory), IClassFixture<CardOffFactory>
{
    [Fact]
    public async Task A_check_that_commits_after_the_read_of_a_queued_card_gives_200()
    {
        int light = await IdOfAsync(Star);
        using var own = new CardRoomFactory();
        own.Hooks.Reset();
        own.Hooks.Answer = request => request.Purpose switch
        {
            "card" => GoodCard(),
            "verify" => VerifyAnswerJson([], []),
            _ => null,
        };
        using HttpClient client = own.CreateClient();
        Assert.True((await client.PostAsync($"/api/knowledge/{light}/card", null, Ct)).IsSuccessStatusCode);
        own.Hooks.BeforeRequest = Once(() => VerifyOnAsync(own, light));

        HttpResponseMessage response = await client.PostAsync($"/api/knowledge/{light}/card/verification", null, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty(own.Services.GetRequiredService<CardBoard>().Read(light).Checks);
        Assert.Null(await own.Services.GetRequiredService<IVerificationConsumer>().TakeAsync(TimeSpan.Zero, Ct));
    }

    [Fact]
    public async Task A_check_that_commits_after_the_read_of_a_deferred_card_gives_200_even_with_the_cap_spent()
    {
        int light = await IdOfAsync(Star);
        int gravity = await IdOfAsync("Гравитация");
        // The cap is one: the card of gravity holds the place of the day, the card of light is deferred. A check of light that was
        // under way (the row of an attempt counts only the rows) spends the day with its attempt and commits.
        using var own = new CardCapOneFactory();
        own.Hooks.Reset();
        own.Hooks.Answer = request => request.Purpose switch
        {
            "card" => GoodCard(),
            "verify" => VerifyAnswerJson([], []),
            _ => null,
        };
        using HttpClient client = own.CreateClient();
        Assert.True((await client.PostAsync($"/api/knowledge/{gravity}/card", null, Ct)).IsSuccessStatusCode);
        Assert.True((await client.PostAsync($"/api/knowledge/{light}/card", null, Ct)).IsSuccessStatusCode);
        CardBoard board = own.Services.GetRequiredService<CardBoard>();
        own.Hooks.BeforeRequest = Once(() => VerifyOnAsync(own, light));

        HttpResponseMessage response = await client.PostAsync($"/api/knowledge/{light}/card/verification", null, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(1, own.Hooks.CallsOf("verify"));
        Assert.Empty(board.Read(light).Checks);
    }

    [Fact]
    public async Task A_request_that_meets_a_newer_version_again_and_again_reads_until_the_board_decides()
    {
        int light = await IdOfAsync(Star);
        using var own = new CardRoomFactory();
        own.Hooks.Reset();
        own.Hooks.Answer = request => request.Purpose == "card" ? GoodCard() : null;
        using HttpClient client = own.CreateClient();
        Assert.True((await client.PostAsync($"/api/knowledge/{light}/card", null, Ct)).IsSuccessStatusCode);
        var budget = new StaleBudget(staleAnswers: 6);
        await using AsyncServiceScope scope = own.Services.CreateAsyncScope();
        var handler = new RequestHandler(
            scope.ServiceProvider.GetRequiredService<IAtlasDb>(), budget, scope.ServiceProvider.GetRequiredService<WriteMode>());

        VerificationRequested result = await handler.Handle(new RequestCommand(light), Ct);

        Assert.Equal(VerificationRequested.Queued, result);
        Assert.Equal(7, budget.Calls);
    }

    // The check as the background service sends it, for the current version, on the service of the test.
    private async Task VerifyOnAsync(CardFactory service, int knowledgeId)
    {
        int version = await CurrentVersionAsync(knowledgeId);
        await using AsyncServiceScope scope = service.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ISender>().Send(new VerifyCommand(knowledgeId, version), Ct);
    }

    private static Func<Task> Once(Func<Task> action)
    {
        int calls = 0;
        return () => Interlocked.Increment(ref calls) == 1 ? action() : Task.CompletedTask;
    }

    // A budget whose board keeps saying that a newer version was confirmed, the given number of times, and then queues the card.
    private sealed class StaleBudget(int staleAnswers) : IVerificationBudget
    {
        public int Calls { get; private set; }

        public long Mark => 0;

        public Task<RequestOutcome> RequestAsync(int knowledgeId, int descriptionId, long seen, CancellationToken ct) =>
            Task.FromResult(++Calls <= staleAnswers ? RequestOutcome.Stale : RequestOutcome.Queued);

        public Task<CardCheck> ReserveAsync(int knowledgeId, int descriptionId, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<bool> AttemptAsync(Atlas.Domain.Generation attempt, int knowledgeId, int descriptionId, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<int> RefillAsync(IReadOnlyList<QueuedCard> newestFirst, DateTimeOffset? at, CancellationToken ct) =>
            throw new NotSupportedException();
    }
}
