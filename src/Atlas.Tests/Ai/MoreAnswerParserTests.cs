using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Ai;

namespace Atlas.Tests.Ai;

public sealed class MoreAnswerParserTests
{
    private static readonly string[] Families = ["explanation", "context"];

    private const string GoodLink = """
        {"to": "Оптика", "family": "context", "kind": "раздел физики", "claim": "Свет изучает оптика.",
         "status": "theory", "source": "own"}
        """;

    [Fact]
    public void A_paragraph_and_links_are_read()
    {
        string text = $$"""{"paragraph": "Ещё о [[Оптика|свете]].", "links": [{{GoodLink}}]}""";

        MoreAnswer answer = MoreAnswerParser.Parse(text, Families);

        Assert.Equal("Ещё о [[Оптика|свете]].", answer.Paragraph);
        Assert.Equal("Оптика", Assert.Single(answer.Links).To);
        Assert.Equal(text, answer.Json);
    }

    [Theory]
    [InlineData("""{"paragraph": "Текст."}""")]
    [InlineData("""{"paragraph": "Текст.", "links": []}""")]
    [InlineData("""{"paragraph": "Текст.", "links": [{"family": "nowhere"}]}""")]
    public void No_links_is_fine(string text) => Assert.Empty(MoreAnswerParser.Parse(text, Families).Links);

    [Fact]
    public void A_link_that_is_not_usable_is_dropped_with_its_reason()
    {
        const string bad = """{"to": "Оптика", "family": "nowhere", "kind": "вид", "claim": "У."}""";
        string text = $$"""{"paragraph": "Текст.", "links": [{{bad}}, {{GoodLink}}]}""";

        MoreAnswer answer = MoreAnswerParser.Parse(text, Families);

        Assert.Single(answer.Links);
        Assert.Contains("unknown family", Assert.Single(answer.Dropped), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("""{"links": []}""")]
    [InlineData("""{"paragraph": "  ", "links": []}""")]
    [InlineData("""{"paragraph": 5}""")]
    public void An_empty_paragraph_is_more_no_paragraph(string text)
    {
        AiBadAnswerException error = Assert.Throws<AiBadAnswerException>(() => MoreAnswerParser.Parse(text, Families));

        Assert.Equal(MessageKey.AiMoreNoParagraph.With().Key, error.Detail.Key);
    }

    [Fact]
    public void Marks_that_are_not_closed_are_card_brackets()
    {
        const string text = """{"paragraph": "Незакрытая [[Оптика."}""";

        AiBadAnswerException error = Assert.Throws<AiBadAnswerException>(() => MoreAnswerParser.Parse(text, Families));

        Assert.Equal(MessageKey.AiCardBrackets.With().Key, error.Detail.Key);
    }

    [Theory]
    [InlineData("Нет объекта")]
    [InlineData("{\"paragraph\": ")]
    public void An_answer_off_the_form_is_ai_bad_answer(string text)
    {
        AiBadAnswerException error = Assert.Throws<AiBadAnswerException>(() => MoreAnswerParser.Parse(text, Families));

        Assert.Equal(ProblemCode.AiBadAnswer, error.Code);
    }
}

public sealed class MoreParagraphTests
{
    [Fact]
    // the words are "Первое предложение. Второе." - 27 characters; the marks do not count
    public void A_paragraph_that_fits_is_kept_as_it_is() =>
        Assert.Equal("Первое [[Оптика|предложение]]. Второе.", MoreParagraph.Fit("Первое [[Оптика|предложение]]. Второе.", 27));

    [Fact]
    public void A_long_paragraph_is_cut_at_the_end_of_the_last_sentence_that_fits()
    {
        const string paragraph = "Первое предложение. Второе предложение! Третье предложение?";

        Assert.Equal("Первое предложение. Второе предложение!", MoreParagraph.Fit(paragraph, 45));
        Assert.Equal("Первое предложение.", MoreParagraph.Fit(paragraph, 38));
    }

    [Fact]
    public void An_ellipsis_ends_a_sentence() => Assert.Equal("Раз…", MoreParagraph.Fit("Раз… Два три четыре", 6));

    [Fact]
    // "3.14" and "a.b" have no white space after the dot
    public void A_full_stop_inside_a_word_or_a_number_is_not_the_end_of_a_sentence() =>
        Assert.Equal("Число 3.14 известно.", MoreParagraph.Fit("Число 3.14 известно. Потом a.b и длинное продолжение.", 22));

    [Fact]
    // The only dot before the limit is inside a mark: the prefix there is not balanced, so the earlier sentence is taken
    public void The_marks_of_the_cut_text_stay_closed() =>
        Assert.Equal("Начало.", MoreParagraph.Fit("Начало. Слово [[Св. Павел|Павел]] идёт дальше. Конец.", 20));

    [Fact]
    public void Null_when_not_even_the_first_sentence_fits() =>
        Assert.Null(MoreParagraph.Fit("Одно очень длинное первое предложение. Второе.", 10));

    [Fact]
    public void Null_when_there_is_no_sentence_end_and_the_paragraph_is_too_long() =>
        Assert.Null(MoreParagraph.Fit("Длинный текст без конца предложения", 10));
}
