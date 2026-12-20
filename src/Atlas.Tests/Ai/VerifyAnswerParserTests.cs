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
    [InlineData("""[{"fixes": [], "links": [], "corrections": []}]""")]
    [InlineData("```json\n[{\"fixes\": [], \"links\": [], \"corrections\": []}]\n```")]
    [InlineData("""Результат: [{"fixes":[],"links":[],"corrections":[]}]""")]
    [InlineData("Вот результат:\n```json\n[{\"fixes\": [], \"links\": [], \"corrections\": []}]\n```")]
    [InlineData("""Результат [проверено]: [{"fixes":[],"links":[],"corrections":[]}]""")]
    [InlineData("Всё верно, ничего менять не нужно.")]
    [InlineData("{\"fixes\": [], \"links\": ")]
    [InlineData("""{"result":{"fixes":[],"links":[],"corrections":[]},"next":""")]
    [InlineData("""{"result":{"fixes":[],"links":[],"corrections":[]},"next": потом""")]
    [InlineData("""Итог [ {"fixes":[],"links":[],"corrections":[]}""")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} {"fixes":[],"links":[],"corrections":[]}""")]
    [InlineData("Первый:\n```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\nВторой: {\"fixes\":[],\"links\":[]}")]
    [InlineData("{\"fixes\":[],\"links\":[],\"corrections\":[]}\n[\"Утверждение неверно\"]")]
    [InlineData("```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\n```json\n[{\"id\": 10, \"action\": \"drop\"}]\n```")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} и ещё [[1, 2]]""")]
    public void An_answer_that_is_not_the_three_arrays_is_bad(string text) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));

    // GPT, seventh check, finding 3: only a numeric reference in a line of words is forgiven. A second block of JSON, before the
    // object or after it, and an array with a boolean or a null are a second value: the answer is ambiguous and is refused.
    [Theory]
    [InlineData("```json\n[false]\n```\n```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```")]
    [InlineData("```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\n```json\n[false]\n```")]
    [InlineData("```json\n[1, 2]\n```\n```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```")]
    [InlineData("```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\n```json\n[1]\n```")]
    [InlineData("```\n[]\n```\n{\"fixes\":[],\"links\":[],\"corrections\":[]}")]
    [InlineData("```json [1] ```\n{\"fixes\":[],\"links\":[],\"corrections\":[]}")]
    [InlineData("""Проверено [true]: {"fixes":[],"links":[],"corrections":[]}""")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} итог [null]""")]
    [InlineData("""Ответ [1, false]: {"fixes":[],"links":[],"corrections":[]}""")]
    public void A_second_block_of_JSON_or_an_array_with_a_literal_beside_the_object_is_bad(string text) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));

    // GPT, eighth check, finding 4: arrays of numbers that share a line only with each other, with the marks of a code block or with
    // punctuation are not references of the words - nothing on the line is a word. Each is a value, so the answer is refused.
    [Theory]
    [InlineData("```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\n```json\n[1] [2]\n```")]
    [InlineData("```\n[1] [2]\n```\n```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```")]
    [InlineData("```json [1] [2] ```\n{\"fixes\":[],\"links\":[],\"corrections\":[]}")]
    [InlineData("{\"fixes\":[],\"links\":[],\"corrections\":[]}\n[1], [2, 3]; []\n")]
    public void Arrays_of_numbers_in_a_code_fence_of_their_own_or_an_empty_array_are_bad(string text) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));

    // TD-48 (GPT, tenth check, finding 4; the rule of the coordinator, the author may cancel it): a reference of digits is forgiven
    // only on a line that also has words. A line that holds nothing but references - with blanks, a bullet or other marks, or with
    // the object alone - is a second JSON value beside the object, and the answer is refused.
    [Theory]
    [InlineData("[1, 2]\n{\"fixes\":[],\"links\":[],\"corrections\":[]}")]
    [InlineData("{\"fixes\":[],\"links\":[],\"corrections\":[]}\n[3]\n")]
    [InlineData("{\"fixes\":[],\"links\":[],\"corrections\":[]}\n[10,11]")]
    [InlineData("{\"fixes\":[],\"links\":[],\"corrections\":[]}\n- [4]\n")]
    [InlineData("{\"fixes\":[],\"links\":[],\"corrections\":[]}\n  * [4], [5]\n")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} [3]""")]
    [InlineData("""[1] {"fixes":[],"links":[],"corrections":[]}""")]
    [InlineData("Источники:\n[1]\n{\"fixes\":[],\"links\":[],\"corrections\":[]}")]
    [InlineData("```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\nСм. также [2].\n[3]")]
    public void A_reference_of_digits_on_a_line_without_words_is_bad(string text) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));

    // TD-50 (GPT on the fix of TD-48): words on the other side of the object count for a reference only when the object, with its
    // fence, stands on one line - the line where a multiline object opens is not the line where it closes. And a line ends with LF,
    // CRLF or a bare CR alike.
    [Theory]
    [InlineData("Итог: {\n\"fixes\":[],\"links\":[],\"corrections\":[]\n} [3]")]
    [InlineData("[1] {\n\"fixes\":[],\"links\":[],\"corrections\":[]\n} - по источнику")]
    [InlineData("Итог: {\r\"fixes\":[],\"links\":[],\"corrections\":[]\r} [3]")]
    [InlineData("Итог: ```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n``` [3]")]
    [InlineData("[1] ```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n``` - по источнику")]
    [InlineData("Sources:\r[1]\r{\"fixes\":[],\"links\":[],\"corrections\":[]}")]
    [InlineData("{\"fixes\":[],\"links\":[],\"corrections\":[]}\r[3]\rSee also.")]
    [InlineData("Sources: {\"fixes\":[],\"links\":[],\"corrections\":[]}\r[3]")]
    public void A_reference_on_another_line_than_the_words_of_a_multiline_object_or_after_a_bare_CR_is_bad(string text) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));

    // GPT, ninth check, finding 3: the shape is strict. The words around the object hold no brace at all and no bracket but a
    // reference of digits; the fence is one, opened and closed around the object.
    [Theory]
    [InlineData("{\"fixes\":[],\"links\":[],\"corrections\":[]}\n[1] [2] }")]
    [InlineData("} [1] [2]\n{\"fixes\":[],\"links\":[],\"corrections\":[]}")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} }""")]
    [InlineData("""Вот {итог} проверки: {"fixes":[],"links":[],"corrections":[]} Готово [1].""")]
    [InlineData("""Результат [проверено]: {"fixes":[],"links":[],"corrections":[]}""")]
    [InlineData("""Источники [1, 2] и []: {"fixes":[],"links":[],"corrections":[]} [3]""")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} см. [ 1 ]""")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} см. [1,]""")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} см. [-1]""")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} см. [1.5]""")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} см. [1""")]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]} см. 1]""")]
    [InlineData("```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}")]
    [InlineData("{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```")]
    [InlineData("```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\n```")]
    [InlineData("```\nпример\n```\n```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```")]
    public void A_brace_or_a_bracket_that_is_not_a_reference_or_a_second_fence_around_the_object_is_bad(string text) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));

    [Theory]
    [InlineData("""{"fixes":[],"links":[],"corrections":[]}""")]
    [InlineData("  \n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n")]
    [InlineData("```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```")]
    [InlineData("```\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\n")]
    [InlineData("```json {\"fixes\":[],\"links\":[],\"corrections\":[]} ```")]
    [InlineData("""Вот результат проверки: {"fixes":[],"links":[],"corrections":[]} Готово.""")]
    [InlineData("Результат:\n```json\n{\"fixes\": [], \"links\": [], \"corrections\": [\"Есть [скобки], } и ``` в строке\"]}\n```")]
    [InlineData("""Ответ [1]: {"fixes":[],"links":[],"corrections":[]} см. [2]""")]
    [InlineData("По источнику [1]:\n```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\nСм. также [2, 3] и [4,5].")]
    [InlineData("""Ответ: {"fixes":[],"links":[],"corrections":[]} [2]""")]
    [InlineData("""[1] {"fixes":[],"links":[],"corrections":[]} - по источнику""")]
    [InlineData("```json\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\n```\n- источник [4]\n- и ещё [5, 6]\n")]
    [InlineData("Ответ [1]:\r\n```json\r\n{\"fixes\":[],\"links\":[],\"corrections\":[]}\r\n```\r\nСм. также [2].\r\n")]
    [InlineData("Итог [1]: {\n\"fixes\":[],\"links\":[],\"corrections\":[]\n} см. [2]")]
    public void The_object_alone_in_one_fence_or_with_words_and_references_of_digits_around_it_is_read(string text)
    {
        VerifyAnswer answer = VerifyAnswerParser.Parse(text, Links);

        Assert.Empty(answer.Fixes);
        Assert.Empty(answer.Links);
    }

    // GPT, ninth check, finding 4: the answer is scanned once. Ten thousand references before the object are read at once; the
    // bound is generous (a slow machine reads them in a few milliseconds), a scan that is not linear takes minutes.
    [Fact]
    public void Ten_thousand_references_before_the_object_are_read_in_linear_time()
    {
        string text = "Источники: " + string.Concat(Enumerable.Repeat("[1] ", 10_000)) + """{"fixes":[],"links":[],"corrections":[]}""";
        VerifyAnswerParser.Parse("""{"fixes":[],"links":[],"corrections":[]}""", Links);
        long started = System.Diagnostics.Stopwatch.GetTimestamp();

        VerifyAnswer answer = VerifyAnswerParser.Parse(text, Links);

        Assert.Empty(answer.Fixes);
        Assert.True(System.Diagnostics.Stopwatch.GetElapsedTime(started) < TimeSpan.FromMilliseconds(200));
    }

    [Theory]
    [InlineData("""{"fixes": [{"replace": "x"}], "links": [], "corrections": []}""")]
    [InlineData("""{"fixes": [{"find": "", "replace": "x"}], "links": [], "corrections": []}""")]
    [InlineData("""{"fixes": [{"find": "x"}], "links": [], "corrections": []}""")]
    [InlineData("""{"fixes": ["x"], "links": [], "corrections": []}""")]
    public void A_fix_without_find_or_replace_is_bad(string text) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));

    [Fact]
    public void A_fix_may_replace_with_nothing()
    {
        const string text = """{"fixes": [{"find": "лишнее", "replace": ""}], "links": [], "corrections": []}""";

        VerifyAnswer answer = VerifyAnswerParser.Parse(text, Links);

        Assert.Equal(new TextFix("лишнее", ""), Assert.Single(answer.Fixes));
    }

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
    public void A_link_change_that_is_foreign_repeated_or_off_the_form_is_bad(string change)
    {
        string text = $$"""{"fixes": [], "links": [{{change}}], "corrections": []}""";

        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));
    }

    [Fact]
    public void A_correction_that_is_not_a_string_is_bad()
    {
        const string text = """{"fixes": [], "links": [], "corrections": [5]}""";

        Assert.Throws<BadVerifyAnswerException>(() => VerifyAnswerParser.Parse(text, Links));
    }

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

    private static string ErrorOf(string text, TextFix[] fixes, int scopeStart = 0) =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply(text, fixes, scopeStart)).Message;

    [Fact]
    public void An_edit_replaces_the_piece_it_found_once()
    {
        string result = VerifyFixes.Apply("Открыт в 1903 году, в [[Берн|Берне]].", [Fix("1903", "1905")]);

        Assert.Equal("Открыт в 1905 году, в [[Берн|Берне]].", result);
    }

    [Fact]
    public void Several_edits_are_made_at_their_places_in_the_original_whatever_the_order_given()
    {
        string result = VerifyFixes.Apply("А Б В", [Fix("В", "ВВВ"), Fix("А", "Аа"), Fix("Б", "Бб")]);

        Assert.Equal("Аа Бб ВВВ", result);
    }

    [Fact]
    public void An_edit_that_finds_nothing_is_bad() =>
        Assert.Contains("not in the text", ErrorOf("Текст.", [Fix("нет", "есть")]), StringComparison.Ordinal);

    [Fact]
    public void An_edit_that_finds_two_places_is_bad() =>
        Assert.Contains("more than once", ErrorOf("Да, да и да.", [Fix("да", "нет")]), StringComparison.Ordinal);

    [Fact]
    public void The_comparison_is_ordinal_so_the_case_counts() =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply("Свет.", [Fix("свет", "луч")]));

    [Fact]
    public void Overlapping_edits_are_bad()
    {
        string message = ErrorOf("Закон Ньютона", [Fix("Закон Нью", "Правило"), Fix("Ньютона", "Эйлера")]);

        Assert.Contains("overlap", message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_same_piece_twice_is_bad() =>
        Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply("Один.", [Fix("Один", "Два"), Fix("Один", "Три")]));

    [Fact]
    public void Edits_that_leave_the_text_empty_are_bad() =>
        Assert.Contains("empty", ErrorOf("Всё.", [Fix("Всё.", "  ")]), StringComparison.Ordinal);

    [Theory]
    [InlineData("Слово [[Оптика]] тут.", "[[Оптика]]", "[[Оптика")]
    [InlineData("Слово тут.", "Слово", "[[[Слово]]")]
    [InlineData("Слово тут.", "Слово", "Слово]]")]
    public void Edits_that_leave_marks_unclosed_are_bad(string text, string find, string replace) =>
        Assert.Contains("marks", ErrorOf(text, [Fix(find, replace)]), StringComparison.Ordinal);

    [Fact]
    public void An_edit_may_add_the_marks_a_second_pass_found_missing()
    {
        string result = VerifyFixes.Apply("Говорил Эйнштейн тут.", [Fix("Эйнштейн", "[[Эйнштейн]]")]);

        Assert.Equal("Говорил [[Эйнштейн]] тут.", result);
    }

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
    public void With_a_scope_a_piece_that_stands_only_in_the_earlier_text_is_not_found()
    {
        const string earlier = "Первый абзац про 1903.";
        string text = earlier + "\n\nВторой абзац.";

        string message = ErrorOf(text, [Fix("1903", "1905")], earlier.Length + 2);

        Assert.Contains("not in the text", message, StringComparison.Ordinal);
    }
}
