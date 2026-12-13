using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Cards;

/// <summary>
/// A check whose commit was not confirmed and whose outcome the database cannot tell either (GPT, third diff check): the state is
/// forgotten, not failed, and the exception is in the log of the service, not lost.
/// </summary>
public sealed class VerifyOutcomeLogTests(TestDatabase database, CardLogFactory factory)
    : CardScenario(database, factory), IClassFixture<CardLogFactory>
{
    [Fact]
    public async Task A_reread_that_fails_for_good_after_a_lost_commit_forgets_the_state_and_logs_the_exception()
    {
        int star = await IdOfAsync("Атом");
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        await WriteCardAsync(star);
        var fault = new InvalidOperationException("the reread is refused for good");
        Hooks.Commit = CommitMode.LoseConfirmation;
        Hooks.BeforeOutcomeRead = () => throw fault;

        await VerifyAsync(star);

        Assert.Empty(factory.Services.GetRequiredService<CardBoard>().Read(star).Checks);
        Assert.Contains(factory.Logs.Exceptions(), e => e.Level == LogLevel.Error && ReferenceEquals(e.Exception, fault));
        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(star));
        Assert.NotEqual(CardCheck.Failed, read.Card!.Check);
    }
}
