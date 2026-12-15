using System.Net;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Cards;

/// <summary>
/// The commit of a card and what the service does when its outcome is not known (plan B003, finding 6). The board of the service lives
/// as long as the factory, so each test takes a star of its own.
/// </summary>
public sealed class CardCommitTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private CardBoard Board => factory.Services.GetRequiredService<CardBoard>();

    [Fact]
    public async Task A_lost_confirmation_of_a_commit_that_was_made_is_a_card_with_its_check_pending()
    {
        int star = await IdOfAsync("Свет");
        AnswerCardWith(GoodCard());
        Hooks.Commit = CommitMode.LoseConfirmation;

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(star));

        Assert.Equal(CardCheck.Pending, written.Card!.Check);
        Assert.Single(Board.Read(star).Checks);
        Assert.Equal(1, await CountAsync("description", $"knowledge_id = {star} AND is_current"));
    }

    [Fact]
    public async Task A_commit_that_was_not_made_is_a_500_leaves_no_state_and_no_place_and_a_retry_asks_the_AI_again()
    {
        int star = await IdOfAsync("Время");
        AnswerCardWith(GoodCard());
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        int placeBefore = FirstCapWithAFreePlace();
        Hooks.Commit = CommitMode.FailBeforeCommit;

        HttpResponseMessage failed = await WriteCardAsync(star);

        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        AssertNoStateAndNoPlace(star, placeBefore);
        Assert.Equal(before, await AtlasRowsAsync());

        Hooks.Commit = CommitMode.Real;
        HttpResponseMessage retried = await WriteCardAsync(star);

        Assert.Equal(HttpStatusCode.OK, retried.StatusCode);
        Assert.Equal(2, Hooks.CallsOf("card"));
    }

    [Fact]
    public async Task A_commit_that_could_not_even_be_sent_is_a_500_and_the_reserved_version_is_withdrawn()
    {
        int star = await IdOfAsync("Фотон");
        AnswerCardWith(GoodCard());
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        int placeBefore = FirstCapWithAFreePlace();
        // An ordinary failure before COMMIT is sent, not "the outcome is unknown": the write is rolled back for certain.
        Hooks.BeforeCommit = _ => throw new InvalidOperationException("The number of the transaction could not be read.");

        HttpResponseMessage failed = await WriteCardAsync(star);

        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        AssertNoStateAndNoPlace(star, placeBefore);
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task The_limit_that_passes_after_the_rows_are_saved_and_before_the_commit_is_a_504_and_no_state()
    {
        int star = await IdOfAsync("Луна");
        AnswerCardWith(GoodCard());
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        int placeBefore = FirstCapWithAFreePlace();
        Hooks.AfterSave = PassTheLimit;

        HttpResponseMessage response = await WriteCardAsync(star);

        Assert.Equal(HttpStatusCode.GatewayTimeout, response.StatusCode);
        Assert.Equal("ai-timeout", await ProblemTypeAsync(response));
        AssertNoStateAndNoPlace(star, placeBefore);
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task The_limit_that_passes_after_a_successful_read_of_the_answer_is_a_504_and_the_place_is_free()
    {
        int star = await IdOfAsync("Звезда");
        AnswerCardWith(GoodCard());
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        int placeBefore = FirstCapWithAFreePlace();
        Hooks.AfterWrittenRead = PassTheLimit;

        HttpResponseMessage response = await WriteCardAsync(star);

        Assert.Equal(HttpStatusCode.GatewayTimeout, response.StatusCode);
        Assert.Equal("ai-timeout", await ProblemTypeAsync(response));
        AssertNoStateAndNoPlace(star, placeBefore);
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_reader_of_the_answer_that_fails_leaves_no_state_and_no_card()
    {
        int star = await IdOfAsync("Вода");
        AnswerCardWith(GoodCard());
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        int placeBefore = FirstCapWithAFreePlace();
        Hooks.BeforeWrittenRead = FailTheReading;

        HttpResponseMessage response = await WriteCardAsync(star);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        AssertNoStateAndNoPlace(star, placeBefore);
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_lost_confirmation_of_the_commit_of_a_check_that_was_made_is_a_check_that_is_done()
    {
        int star = await IdOfAsync("Гравитация");
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        await WriteCardAsync(star);
        Hooks.Commit = CommitMode.LoseConfirmation;

        await VerifyAsync(star);

        Assert.Empty(Board.Read(star).Checks);
        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(star));
        Assert.Equal(CardCheck.Done, read.Card!.Check);
        Assert.Equal(Verification.AiVerified, read.Card.Verification);
        Assert.Equal(2, await CountAsync("description", $"knowledge_id = {star}"));
    }

    [Fact]
    public async Task A_commit_of_a_check_that_was_not_made_is_a_failed_check_with_only_the_row_of_the_attempt()
    {
        int star = await IdOfAsync("Атом");
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([("которое видит глаз", "которое воспринимает глаз")], []));
        await WriteCardAsync(star);
        Hooks.Commit = CommitMode.FailBeforeCommit;

        await VerifyAsync(star);

        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(star));
        Assert.Equal(CardCheck.Failed, read.Card!.Check);
        Assert.Equal(Verification.AiCreated, read.Card.Verification);
        Assert.Empty(read.Card.Corrections);
        Assert.Equal(1, await CountAsync("description", $"knowledge_id = {star}"));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {star} AND raw_output IS NULL"));
    }

    private Task PassTheLimit()
    {
        factory.Clock.Advance(TimeSpan.FromSeconds(191));
        return Task.CompletedTask;
    }

    private static Task FailTheReading() => throw new InvalidOperationException("The reading of the answer failed.");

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

    // No state of a check for the knowledge, and no place held by it: the cap that is enough is the one that was enough before.
    private void AssertNoStateAndNoPlace(int knowledgeId, int placeBefore)
    {
        Assert.Empty(Board.Read(knowledgeId).Checks);
        Assert.Equal(placeBefore, FirstCapWithAFreePlace());
    }
}
