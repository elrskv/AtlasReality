using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// An answer of the check that cannot be used (spec B003, UC-3; criterion 8; finding 1): the card stays "created by AI", its check is
/// <c>failed</c>, and the only trace of the attempt is its row, without an answer.
/// </summary>
public sealed class VerifyFailureTests(TestDatabase database, CardWorkerFactory factory)
    : CardScenario(database, factory), IClassFixture<CardWorkerFactory>
{
    [Theory]
    [InlineData("words")]
    [InlineData("empty-object")]
    [InlineData("array")]
    [InlineData("foreign-object")]
    [InlineData("missing-find")]
    [InlineData("twice")]
    [InlineData("overlap")]
    [InlineData("empty-result")]
    [InlineData("unclosed")]
    [InlineData("foreign-link")]
    public async Task An_answer_that_cannot_be_used_fails_the_check_and_leaves_only_the_row_of_the_attempt(string kind)
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndVerify(GoodCard(), ids => AnswerFor(kind, ids));
        await WriteCardAsync(light);

        KnowledgeView after = await UntilCheckAsync(light, CardCheck.Failed);

        CardView card = after.Card!;
        Assert.Equal(Verification.AiCreated, card.Verification);
        Assert.Equal("Свет — это излучение, которое видит глаз; его частицы — фотоны. Изучает свет Оптика.", card.Description);
        Assert.Equal(4, card.Links.Count);
        Assert.Empty(card.Corrections);
        Assert.Equal(1, Hooks.CallsOf("verify"));
        string attempts = $"purpose = 'verify' AND knowledge_id = {light}";
        Assert.Equal(1, await CountAsync("generation", attempts + " AND raw_output IS NULL AND model = ''"));
        Assert.Equal(1, await CountAsync("generation", attempts));
        Assert.Equal(1, await CountAsync("description", $"knowledge_id = {light}"));
        Assert.Equal(4, await CountAsync("link", $"from_id = {light} AND retired_at IS NULL"));
        Assert.Equal(
            0,
            await CountAsync("claim c JOIN atlas.link l ON l.id = c.link_id", $"l.from_id = {light} AND c.verification <> 'ai_created'"));
    }

    private static string AnswerFor(string kind, IReadOnlyList<int> ids)
    {
        return kind switch
        {
            "words" => "Всё верно, ничего менять не нужно.",
            "empty-object" => "{}",
            "array" => "[{\"fixes\": [], \"links\": [], \"corrections\": []}]",
            "foreign-object" => "{\"answer\": \"всё хорошо\"}",
            "missing-find" => VerifyAnswerJson([("такого куска в тексте нет", "x")], []),
            "twice" => VerifyAnswerJson([("вет", "x")], []),
            "overlap" => VerifyAnswerJson([("видит глаз", "x"), ("глаз;", "y")], []),
            "empty-result" => VerifyAnswerJson([(GoodDescription, "  ")], []),
            "unclosed" => VerifyAnswerJson([("[[Оптика]]", "[[Оптика")], []),
            "foreign-link" => VerifyAnswerJson([], [new { id = ids.Max() + 1000, action = "drop" }]),
            _ => throw new ArgumentOutOfRangeException(nameof(kind)),
        };
    }
}
