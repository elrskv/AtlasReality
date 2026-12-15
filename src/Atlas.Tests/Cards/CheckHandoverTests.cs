using System.Net;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using VerifyCommand = Atlas.Application.Features.Cards.VerifyCard.Command;

namespace Atlas.Tests.Cards;

/// <summary>
/// The board between a commit and its confirmation (GPT, sixth diff check): a check that reads a newer version that "more" committed but
/// has not yet confirmed hands its place to that version; a request that reads a version whose confirmation was lost queues it for good,
/// so that the failed read of the outcome that follows does not take it away after the 202.
/// </summary>
public sealed class CheckHandoverTests(TestDatabase database, CardOffFactory factory)
    : CardScenario(database, factory), IClassFixture<CardOffFactory>
{
    [Fact]
    public async Task A_check_that_reads_the_version_of_more_before_its_confirmation_hands_the_single_place_to_it()
    {
        int light = await IdOfAsync(Star);
        using var own = new CardCapOneFactory();
        own.Hooks.Reset();
        AnswerCardAndMoreOn(own);
        using HttpClient client = own.CreateClient();
        Assert.True((await client.PostAsync($"/api/knowledge/{light}/card", null, Ct)).IsSuccessStatusCode);
        int first = await CurrentVersionAsync(light);
        IVerificationConsumer consumer = own.Services.GetRequiredService<IVerificationConsumer>();
        VerificationTicket? taken = await consumer.TakeAsync(TimeSpan.Zero, Ct);
        Assert.Equal(new VerificationTicket(light, first), taken);
        // "More" commits on a full day (its version is deferred); the confirmation is lost, and while the outcome is asked about, the
        // check of the first version reads the current one, which the board has not heard of yet.
        own.Hooks.Commit = CommitMode.LoseConfirmation;
        own.Hooks.BeforeOutcomeRead = Once(() => VerifyOnAsync(own, light, first));

        HttpResponseMessage more = await client.PostAsync($"/api/knowledge/{light}/card/more", null, Ct);
        Assert.True(more.IsSuccessStatusCode);
        consumer.Complete(taken!.Value);

        int second = await CurrentVersionAsync(light);
        Assert.NotEqual(first, second);
        // The answer was read before the commit as "deferred"; the place came before the confirmation, and the answer says so (GPT,
        // eighth check, finding 3): the sky stops asking about a deferred card.
        Assert.Equal(CardCheck.Pending, (await ReadAsync<WrittenKnowledgeView>(more)).Card!.Check);
        CardBoard board = own.Services.GetRequiredService<CardBoard>();
        Assert.Equal(CardCheck.Pending, board.Read(light).Checks[second]);
        Assert.Equal(new VerificationTicket(light, second), await consumer.TakeAsync(TimeSpan.Zero, Ct));
        Assert.Equal(0, own.Hooks.CallsOf("verify"));
    }

    [Fact]
    public async Task A_request_that_reads_a_card_whose_confirmation_was_lost_keeps_it_queued_when_the_outcome_cannot_be_read()
    {
        int light = await IdOfAsync(Star);
        using var own = new CardRoomFactory();
        own.Hooks.Reset();
        own.Hooks.Answer = request => request.Purpose == "card" ? GoodCard() : null;
        using HttpClient client = own.CreateClient();
        own.Hooks.Commit = CommitMode.LoseConfirmation;
        HttpStatusCode? requested = null;
        own.Hooks.BeforeOutcomeRead = Once(async () =>
        {
            requested = (await client.PostAsync($"/api/knowledge/{light}/card/verification", null, Ct)).StatusCode;
            throw new InvalidOperationException("The database could not tell the outcome.");
        });

        HttpResponseMessage written = await client.PostAsync($"/api/knowledge/{light}/card", null, Ct);

        Assert.False(written.IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.Accepted, requested);
        int version = await CurrentVersionAsync(light);
        CardBoard board = own.Services.GetRequiredService<CardBoard>();
        Assert.Equal(CardCheck.Pending, board.Read(light).Checks[version]);
        IVerificationConsumer consumer = own.Services.GetRequiredService<IVerificationConsumer>();
        Assert.Equal(new VerificationTicket(light, version), await consumer.TakeAsync(TimeSpan.Zero, Ct));
    }

    private static void AnswerCardAndMoreOn(CardFactory service)
    {
        string more = MoreAnswerJson("Ещё одно о свете.", ("Масса", "explanation", "связана с", "Свет и масса."));
        service.Hooks.Answer = request => request.Purpose == "card" ? (request.ReplayVariant == "more" ? more : GoodCard()) : null;
    }

    // The check as the background service sends it for the ticket it took, on the service of the test.
    private static async Task VerifyOnAsync(CardCapOneFactory service, int knowledgeId, int version)
    {
        await using AsyncServiceScope scope = service.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ISender>().Send(new VerifyCommand(knowledgeId, version), Ct);
    }

    private static Func<Task> Once(Func<Task> action)
    {
        int calls = 0;
        return () => Interlocked.Increment(ref calls) == 1 ? action() : Task.CompletedTask;
    }
}
