using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Domain.Codes;

namespace Atlas.Tests.Ai;

public sealed class CardAnswerParserTests
{
    private static readonly string[] Families = ["explanation", "context", "part"];

    private static string Answer(string description, string links) => $$"""{"description": {{description}}, "links": {{links}}}""";

    private const string GoodLink =
        """
        {"to": "Оптика", "family": "context", "kind": "  раздел   физики ", "claim": "Свет изучает оптика.", "status": "established",
         "source": "list"}
        """;

    [Fact]
    public void A_well_formed_answer_is_read()
    {
        const string text = $$"""
            {"description": "Свет — [[Электромагнитное излучение|излучение]].", "links": [{{GoodLink}}], "extra": 1}
            """;

        CardAnswer answer = CardAnswerParser.Parse(text, Families);

        Assert.Equal("Свет — [[Электромагнитное излучение|излучение]].", answer.Description);
        CardAnswerLink link = Assert.Single(answer.Links);
        Assert.Equal(
            new CardAnswerLink("Оптика", "context", "раздел физики", "Свет изучает оптика.", EpistemicStatus.Established, true), link);
        Assert.Empty(answer.Dropped);
        // raw_output is jsonb: the accepted object, from the first brace to the last
        Assert.Equal(text, answer.Json);
    }

    [Fact]
    public void The_json_is_the_object_without_the_fence_around_it()
    {
        string object_ = Answer("\"Текст.\"", $"[{GoodLink}]");

        CardAnswer answer = CardAnswerParser.Parse("Вот ответ:\n```json\n" + object_ + "\n```", Families);

        Assert.Equal(object_, answer.Json);
    }

    [Fact]
    public void Line_breaks_in_the_description_make_it_one_paragraph()
    {
        CardAnswer answer = CardAnswerParser.Parse(Answer("\"  Первое.  \\n\\n  Второе. \"", $"[{GoodLink}]"), Families);

        Assert.Equal("Первое. Второе.", answer.Description);
    }

    [Theory]
    [InlineData("\"\"")]
    [InlineData("\"   \"")]
    [InlineData("5")]
    [InlineData("null")]
    public void An_empty_description_is_card_no_description(string description)
    {
        AiBadAnswerException error = Assert.Throws<AiBadAnswerException>(
            () => CardAnswerParser.Parse(Answer(description, $"[{GoodLink}]"), Families));

        Assert.Equal(MessageKey.AiCardNoDescription.With().Key, error.Detail.Key);
    }

    [Fact]
    public void A_missing_description_is_card_no_description()
    {
        AiBadAnswerException error = Assert.Throws<AiBadAnswerException>(
            () => CardAnswerParser.Parse($$"""{"links": [{{GoodLink}}]}""", Families));

        Assert.Equal(MessageKey.AiCardNoDescription.With().Key, error.Detail.Key);
    }

    [Theory]
    [InlineData("\"Незакрытая [[Оптика.\"")]
    [InlineData("\"Вложенная [[Оптика и [[Свет]] вместе]].\"")]
    [InlineData("\"Лишняя ]] скобка.\"")]
    public void Marks_that_are_not_closed_are_card_brackets(string description)
    {
        AiBadAnswerException error = Assert.Throws<AiBadAnswerException>(
            () => CardAnswerParser.Parse(Answer(description, $"[{GoodLink}]"), Families));

        Assert.Equal(MessageKey.AiCardBrackets.With().Key, error.Detail.Key);
    }

    [Fact]
    public void A_description_over_the_limit_is_card_no_description()
    {
        string answer = Answer("\"" + new string('а', 4001) + "\"", $"[{GoodLink}]");

        Assert.Throws<AiBadAnswerException>(() => CardAnswerParser.Parse(answer, Families));
    }

    [Theory]
    [InlineData("""{"family": "context", "kind": "вид", "claim": "Утверждение."}""", "no target")]
    [InlineData("""{"to": "Оптика", "family": "nowhere", "kind": "вид", "claim": "Утверждение."}""", "unknown family")]
    [InlineData("""{"to": "Оптика", "family": "context", "kind": "   ", "claim": "Утверждение."}""", "no usable kind")]
    [InlineData("""{"to": "Оптика", "family": "context", "claim": "Утверждение."}""", "no usable kind")]
    [InlineData("""{"to": "Оптика", "family": "context", "kind": "вид", "claim": ""}""", "no usable claim")]
    [InlineData("""{"to": "Оптика", "family": "context", "kind": "вид"}""", "no usable claim")]
    public void A_link_that_is_not_usable_is_dropped_with_its_reason(string bad, string reason)
    {
        CardAnswer answer = CardAnswerParser.Parse(Answer("\"Текст.\"", $"[{bad}, {GoodLink}]"), Families);

        Assert.Single(answer.Links);
        string dropped = Assert.Single(answer.Dropped);
        Assert.Contains(reason, dropped, StringComparison.Ordinal);
    }

    [Fact]
    public void A_kind_over_a_hundred_characters_drops_the_link()
    {
        string longKind = new('в', 101);
        string link = $$"""{"to": "Оптика", "family": "context", "kind": "{{longKind}}", "claim": "Утверждение."}""";

        CardAnswer answer = CardAnswerParser.Parse(Answer("\"Текст.\"", $"[{link}, {GoodLink}]"), Families);

        Assert.Single(answer.Links);
        Assert.Single(answer.Dropped);
    }

    [Fact]
    public void A_link_that_is_not_an_object_is_dropped()
    {
        CardAnswer answer = CardAnswerParser.Parse(Answer("\"Текст.\"", $"[\"Оптика\", {GoodLink}]"), Families);

        Assert.Single(answer.Links);
        Assert.Single(answer.Dropped);
    }

    [Fact]
    public void An_invalid_status_becomes_null_and_the_link_stays()
    {
        string link = """{"to": "Оптика", "family": "context", "kind": "вид", "claim": "Утверждение.", "status": "sure"}""";

        CardAnswerLink read = Assert.Single(CardAnswerParser.Parse(Answer("\"Текст.\"", $"[{link}]"), Families).Links);

        Assert.Null(read.Status);
    }

    [Theory]
    [InlineData("""{"to": "Оптика", "family": "context", "kind": "вид", "claim": "Утверждение.", "source": "own"}""")]
    [InlineData("""{"to": "Оптика", "family": "context", "kind": "вид", "claim": "Утверждение.", "source": "somewhere"}""")]
    [InlineData("""{"to": "Оптика", "family": "context", "kind": "вид", "claim": "Утверждение."}""")]
    public void A_source_other_than_list_is_the_AIs_own(string link) =>
        Assert.False(Assert.Single(CardAnswerParser.Parse(Answer("\"Текст.\"", $"[{link}]"), Families).Links).FromList);

    [Fact]
    public void The_family_code_is_matched_without_case_and_returned_as_listed()
    {
        string link = """{"to": "Оптика", "family": " Context ", "kind": "вид", "claim": "Утверждение."}""";

        Assert.Equal("context", Assert.Single(CardAnswerParser.Parse(Answer("\"Текст.\"", $"[{link}]"), Families).Links).Family);
    }

    [Theory]
    [InlineData("[]")]
    [InlineData("""[{"family": "nowhere"}]""")]
    [InlineData("\"not an array\"")]
    public void No_usable_link_is_card_no_links(string links)
    {
        string answer = Answer("\"Текст.\"", links);

        AiBadAnswerException error = Assert.Throws<AiBadAnswerException>(() => CardAnswerParser.Parse(answer, Families));

        Assert.Equal(MessageKey.AiCardNoLinks.With().Key, error.Detail.Key);
    }

    [Theory]
    [InlineData("Конечно! Вот карточка.")]
    [InlineData("{\"description\": \"Текст.\", \"links\": [}")]
    public void An_answer_without_an_object_or_not_json_is_ai_bad_answer(string text) =>
        Assert.Equal(ProblemCode.AiBadAnswer, Assert.Throws<AiBadAnswerException>(() => CardAnswerParser.Parse(text, Families)).Code);

    [Fact]
    public void The_prompt_is_for_the_card_and_keyed_by_the_title()
    {
        var source = new CardSource(
            7, "Свет", "Свет — излучение.",
            [new Candidate(1, "Оптика"), new Candidate(2, "Фотон")],
            [new LinkFamilyInfo(1, "context", "Контекст")],
            new HashSet<int>(),
            []);

        AiRequest request = CardPrompt.For(source);

        Assert.Equal("card", request.Purpose);
        Assert.Equal(CardPrompt.Version, request.PromptVersion);
        Assert.Equal("Свет", request.ReplayKey);
        Assert.Equal("card", request.ReplayVariant);
        Assert.Contains("Title: Свет", request.Prompt, StringComparison.Ordinal);
        Assert.Contains("Свет — излучение.", request.Prompt, StringComparison.Ordinal);
        Assert.Contains($"Оптика{Environment.NewLine}Фотон", request.Prompt, StringComparison.Ordinal);
        Assert.Contains("context - Контекст", request.Prompt, StringComparison.Ordinal);
    }

    [Fact]
    public void A_star_without_candidates_says_every_link_is_the_AIs_own()
    {
        var source = new CardSource(7, "Свет", null, [], [new LinkFamilyInfo(1, "context", "Контекст")], new HashSet<int>(), []);

        AiRequest request = CardPrompt.For(source);

        Assert.Contains("There are no candidates", request.Prompt, StringComparison.Ordinal);
        Assert.DoesNotContain("Start of its article", request.Prompt, StringComparison.Ordinal);
    }
}
