using Atlas.Application.Features.Cards.Ai;
using Atlas.Domain.Codes;

namespace Atlas.Tests.Ai;

public sealed class VerifyAnswerParserTests
{
    private static readonly int[] Links = [10, 11, 12];

    [Fact]
    public void Everything_is_right_only_when_the_three_arrays_are_there_and_empty()
    {
        VerifyAnswer answer = VerifyAnswerParser.Parse("""{"fixes": [], "links": [], "corrections": []}""", Links);

        Assert.Empty(answer.Fixes);
        Assert.Empty(answer.Links);
        Assert.Empty(answer.Corrections);
    }

    [Fact]
    public void A_full_answer_is_read()
    {
        const string text = """
            {"fixes": [{"find": "1903", "replace": "1905"}, {"find": "Свет", "replace": "[[Свет]]"}],
             "links": [{"id": 10, "action": "drop"},
                       {"id": 11, "action": "fix", "claim": "  Новое утверждение. ", "status": "Theory"},
                       {"id": 12, "action": "fix", "claim": "Ещё.", "status": "sure"}],
             "corrections": ["Год открытия исправлен: 1905, а не 1903.", "", "  Связь снята.  "]}
            """;

        VerifyAnswer answer = VerifyAnswerParser.Parse("```json\n" + text + "\n```", Links);

        Assert.Equal([new TextFix("1903", "1905"), new TextFix("Свет", "[[Свет]]")], answer.Fixes);
        Assert.Equal(
            [
                new VerifyLinkChange(10, VerifyAction.Drop, null, null),
                new VerifyLinkChange(11, VerifyAction.Fix, "Новое утверждение.", EpistemicStatus.Theory),
                new VerifyLinkChange(12, VerifyAction.Fix, "Ещё.", null),
            ],
            answer.Links);
        Assert.Equal(["Год открытия исправлен: 1905, а не 1903.", "Связь снята."], answer.Corrections);
        Assert.Equal(text, answer.Json);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("""{"links": [], "corrections": []}""")]
    [InlineData("""{"fixes": [], "corrections": []}""")]
    [InlineData("""{"fixes": [], "links": []}""")]
    [InlineData("""{"answer": "Всё верно."}""")]
    [InlineData("""{"fixes": {}, "links": [], "corrections": []}""")]
    [InlineData("""{"fixes": [], "links": "none", "corrections": []}""")]
    [InlineData("""{"fixes": [], "links": [], "corrections": null}""")]
    [InlineData("[]")]
    [InlineData("[1, 2]")]
    [InlineData("Всё верно, ничего менять не нужно.")]
    [InlineData("{\"fixes\": [], \"links\": ")]
    public void An_answer_that_is_not_the_three_arrays_is_bad(string text) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));

    [Theory]
    [InlineData("""{"fixes": [{"replace": "x"}], "links": [], "corrections": []}""")]
    [InlineData("""{"fixes": [{"find": "", "replace": "x"}], "links": [], "corrections": []}""")]
    [InlineData("""{"fixes": [{"find": "x"}], "links": [], "corrections": []}""")]
    [InlineData("""{"fixes": ["x"], "links": [], "corrections": []}""")]
    public void A_fix_without_find_or_replace_is_bad(string text) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));

    [Fact]
    public void A_fix_may_replace_with_nothing() =>
        Assert.Equal(
            new TextFix("лишнее", ""),
            Assert.Single(VerifyAnswerParser.Parse("""{"fixes": [{"find": "лишнее", "replace": ""}], "links": [], "corrections": []}""", Links).Fixes));

    [Theory]
    [InlineData("""{"id": 99, "action": "drop"}""")]
    [InlineData("""{"id": "10", "action": "drop"}""")]
    [InlineData("""{"action": "drop"}""")]
    [InlineData("""{"id": 10}""")]
    [InlineData("""{"id": 10, "action": "remove"}""")]
    [InlineData("""{"id": 10, "action": "fix"}""")]
    [InlineData("""{"id": 10, "action": "fix", "claim": "   "}""")]
    [InlineData("""{"id": 10, "action": "drop"}, {"id": 10, "action": "drop"}""")]
    [InlineData("""{"id": 10, "action": "drop"}, {"id": 10, "action": "fix", "claim": "Ещё."}""")]
    public void A_link_change_that_is_foreign_repeated_or_off_the_form_is_bad(string change) =>
        Assert.Throws<BadVerifyAnswerException>(
            () => VerifyAnswerParser.Parse($$"""{"fixes": [], "links": [{{change}}], "corrections": []}""", Links));

    [Fact]
    public void A_correction_that_is_not_a_string_is_bad() =>
        Assert.Throws<BadVerifyAnswerException>(
            () => VerifyAnswerParser.Parse("""{"fixes": [], "links": [], "corrections": [5]}""", Links));

    [Fact]
    public void Corrections_are_cut_and_limited_because_they_are_only_for_the_reader()
    {
        string many = string.Join(", ", Enumerable.Range(1, 25).Select(i => $"\"Правка {i}.\""));
        string text = $$"""{"fixes": [], "links": [], "corrections": [{{many}}, "{{new string('я', 400)}}"]}""";

        VerifyAnswer answer = VerifyAnswerParser.Parse(text, Links);

        Assert.Equal(VerifyAnswerParser.MaxCorrections, answer.Corrections.Count);
        Assert.Equal("Правка 20.", answer.Corrections[^1]);
        VerifyAnswer longOne = VerifyAnswerParser.Parse(
            $$"""{"fixes": [], "links": [], "corrections": ["{{new string('я', 400)}}"]}""", Links);
        Assert.Equal(VerifyAnswerParser.MaxCorrection, Assert.Single(longOne.Corrections).Length);
    }
}

public sealed class VerifyFixesTests
{
    private static TextFix Fix(string find, string replace) => new(find, replace);

    [Fact]
    public void An_edit_replaces_the_piece_it_found_once() =>
        Assert.Equal(
            "Открыт в 1905 году, в [[Берн|Берне]].",
            VerifyFixes.Apply("Открыт в 1903 году, в [[Берн|Берне]].", [Fix("1903", "1905")]));

    [Fact]
    public void Several_edits_are_made_at_their_places_in_the_original_whatever_the_order_given() =>
        Assert.Equal("Аа Бб ВВВ", VerifyFixes.Apply("А Б В", [Fix("В", "ВВВ"), Fix("А", "Аа"), Fix("Б", "Бб")]));

    [Fact]
    public void An_edit_that_finds_nothing_is_bad() =>
        Assert.Contains(
            "not in the text",
            Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply("Текст.", [Fix("нет", "есть")])).Message,
            StringComparison.Ordinal);

    [Fact]
    public void An_edit_that_finds_two_places_is_bad() =>
        Assert.Contains(
            "more than once",
            Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply("Да, да и да.", [Fix("да", "нет")])).Message,
            StringComparison.Ordinal);

    [Fact]
    public void The_comparison_is_ordinal_so_the_case_counts() =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply("Свет.", [Fix("свет", "луч")]));

    [Fact]
    public void Overlapping_edits_are_bad() =>
        Assert.Contains(
            "overlap",
            Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply("Закон Ньютона", [Fix("Закон Нью", "Правило"), Fix("Ньютона", "Эйлера")]))
                .Message,
            StringComparison.Ordinal);

    [Fact]
    public void The_same_piece_twice_is_bad() =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply("Один.", [Fix("Один", "Два"), Fix("Один", "Три")]));

    [Fact]
    public void Edits_that_leave_the_text_empty_are_bad() =>
        Assert.Contains(
            "empty",
            Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply("Всё.", [Fix("Всё.", "  ")])).Message,
            StringComparison.Ordinal);

    [Theory]
    [InlineData("Слово [[Оптика]] тут.", "[[Оптика]]", "[[Оптика")]
    [InlineData("Слово тут.", "Слово", "[[[Слово]]")]
    [InlineData("Слово тут.", "Слово", "Слово]]")]
    public void Edits_that_leave_marks_unclosed_are_bad(string text, string find, string replace) =>
        Assert.Contains(
            "marks",
            Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply(text, [Fix(find, replace)])).Message,
            StringComparison.Ordinal);

    [Fact]
    public void An_edit_may_add_the_marks_a_second_pass_found_missing() =>
        Assert.Equal("Говорил [[Эйнштейн]] тут.", VerifyFixes.Apply("Говорил Эйнштейн тут.", [Fix("Эйнштейн", "[[Эйнштейн]]")]));

    [Fact]
    public void With_a_scope_the_earlier_text_is_neither_searched_nor_changed()
    {
        const string earlier = "Первый абзац про 1903.";
        string text = earlier + "\n\nВторой абзац про 1903.";

        // "1903" stands in both paragraphs; in the new one it stands once, so the edit is good and the first paragraph is kept
        Assert.Equal(
            earlier + "\n\nВторой абзац про 1905.",
            VerifyFixes.Apply(text, [Fix("1903", "1905")], earlier.Length + 2));
    }

    [Fact]
    public void With_a_scope_a_piece_that_stands_only_in_the_earlier_text_is_not_found() =>
        Assert.Contains(
            "not in the text",
            Assert.Throws<BadVerifyAnswerException>(
                () => VerifyFixes.Apply("Первый абзац про 1903.\n\nВторой абзац.", [Fix("1903", "1905")], "Первый абзац про 1903.".Length + 2))
                .Message,
            StringComparison.Ordinal);
}
