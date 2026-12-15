using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Cards;

/// <summary>
/// The exits of the check of one card (plan B003, finding 5): however it ends, the version it was given gets an outcome and its place is
/// freed, and the state of a newer version is not touched. The check is sent by hand to a service without its background part.
/// </summary>
public sealed class VerifyExitTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private int _reads;

    private CardBoard Board => factory.Services.GetRequiredService<CardBoard>();

    [Fact]
    public async Task A_ticket_for_a_version_that_is_not_the_current_one_ends_by_its_own_number_and_asks_no_one()
    {
        int star = await IdOfAsync("Свет");
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        await WriteCardAsync(star);
        int old = await CurrentVersionAsync(star);
        await VerifyAsync(star);
        int current = await CurrentVersionAsync(star);
        // A place of a newer version, taken by hand: the ticket of the old one must leave it alone.
        Assert.True(Board.Reserve(star, current, 0, 40));

        await SendAsync(star, old);

        Assert.NotEqual(old, current);
        Assert.Equal(CardCheck.Pending, Board.Read(star).Checks[current]);
        Assert.False(Board.Read(star).Checks.ContainsKey(old));
        Assert.Equal(1, Hooks.CallsOf("verify"));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {star}"));
    }

    [Fact]
    public async Task A_version_that_is_already_checked_ends_without_a_call_and_its_state_is_forgotten()
    {
        int star = await IdOfAsync("Гравитация");
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        await WriteCardAsync(star);
        await VerifyAsync(star);
        int current = await CurrentVersionAsync(star);
        Assert.True(Board.Reserve(star, current, 0, 40));

        await SendAsync(star, current);

        Assert.Empty(Board.Read(star).Checks);
        Assert.Equal(1, Hooks.CallsOf("verify"));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {star}"));
    }

    [Fact]
    public async Task A_failure_of_the_first_read_frees_the_place_of_the_version_and_leaves_other_states_alone()
    {
        int star = await IdOfAsync("Время");
        int other = await IdOfAsync("Луна");
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        await WriteCardAsync(star);
        await WriteCardAsync(other);
        int version = await CurrentVersionAsync(star);
        int otherVersion = await CurrentVersionAsync(other);
        int held = FirstCapWithAFreePlace();
        Hooks.BeforeRead = FailTheFirstRead;

        await Assert.ThrowsAsync<InvalidOperationException>(() => SendAsync(star, version));

        Assert.Equal(CardCheck.Failed, Board.Read(star).Checks[version]);
        Assert.Equal(CardCheck.Pending, Board.Read(other).Checks[otherVersion]);
        Assert.Equal(held - 1, FirstCapWithAFreePlace());
        Assert.Equal(0, Hooks.CallsOf("verify"));
        Assert.Equal(0, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {star}"));
    }

    private Task FailTheFirstRead(CancellationToken ct) =>
        Interlocked.Increment(ref _reads) == 1 ? throw new InvalidOperationException("The first read failed.") : Task.CompletedTask;

    private async Task SendAsync(int knowledgeId, int version)
    {
        await using AsyncServiceScope scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ISender>()
            .Send(new Atlas.Application.Features.Cards.VerifyCard.Command(knowledgeId, version), Ct);
    }

    // The least daily cap at which a card that comes now would get a place: it says how many places are held.
    private int FirstCapWithAFreePlace()
    {
        for (int cap = 1; cap <= 40; cap++)
        {
            if (Board.Reserve(-1, -1, 0, cap))
            {
                Board.Withdraw(-1, -1);
                return cap;
            }
        }

        throw new InvalidOperationException("No cap up to forty gives a place.");
    }
}
