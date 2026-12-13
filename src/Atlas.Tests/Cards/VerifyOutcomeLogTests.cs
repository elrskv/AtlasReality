using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Cards;

/// <summary>
/// A check whose commit was not confirmed and whose outcome the database cannot tell either (GPT, third diff check; spec review,
/// finding 5): the state is forgotten, not failed, and the exception is not swallowed - it goes on to the caller, the loop of the
/// background service, whose <c>catch</c> writes it to the log whole (backend standard, section 4).
/// </summary>
public sealed class VerifyOutcomeLogTests(TestDatabase database, CardLogFactory factory)
    : CardScenario(database, factory), IClassFixture<CardLogFactory>
{
    [Fact]
    public async Task A_reread_that_fails_for_good_after_a_lost_commit_forgets_the_state_and_lets_the_exception_go_to_the_loop()
    {
        int star = await IdOfAsync("Атом");
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        await WriteCardAsync(star);
        var fault = new InvalidOperationException("the reread is refused for good");
        Hooks.Commit = CommitMode.LoseConfirmation;
        Hooks.BeforeOutcomeRead = () => throw fault;

        InvalidOperationException thrown = await Assert.ThrowsAsync<InvalidOperationException>(() => VerifyAsync(star));

        Assert.Same(fault, thrown);
        Assert.Empty(factory.Services.GetRequiredService<CardBoard>().Read(star).Checks);
        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(star));
        Assert.NotEqual(CardCheck.Failed, read.Card!.Check);
    }
}
