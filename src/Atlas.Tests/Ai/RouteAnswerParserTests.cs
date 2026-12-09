using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;

namespace Atlas.Tests.Ai;

public sealed class RouteAnswerParserTests
{
    private const string Good = """
        {"answer": "Ответ.", "route": [{"name": "Свет", "why": "Начало."}, {"name": "Фотон"}],
         "next": ["Первый?", "Второй?", "Третий?"], "extra": 1}
        """;

    [Fact]
    public void A_well_formed_answer_is_read()
    {
        RouteAnswer result = RouteAnswerParser.Parse(Good);

        Assert.Equal("Ответ.", result.Answer);
        Assert.Equal([new RouteAnswerStep("Свет", "Начало."), new RouteAnswerStep("Фотон", "")], result.Route);
        Assert.Equal(3, result.Next.Count);
    }

    [Fact]
    public void A_code_fence_around_the_object_is_forgiven() =>
        Assert.Equal("Ответ.", RouteAnswerParser.Parse("```json\n" + Good + "\n```").Answer);

    [Theory]
    [InlineData("Конечно! Вот ответ.")]
    [InlineData("{\"answer\": \"Ответ.\", \"route\": [}")]
    [InlineData("{\"route\": [{\"name\": \"Свет\"}], \"next\": [\"1\", \"2\", \"3\"]}")]
    [InlineData("{\"answer\": \"Ответ.\", \"route\": [], \"next\": [\"1\", \"2\", \"3\"]}")]
    [InlineData("{\"answer\": \"Ответ.\", \"route\": [{\"why\": \"нет имени\"}], \"next\": [\"1\", \"2\", \"3\"]}")]
    [InlineData("{\"answer\": \"Ответ.\", \"route\": [{\"name\": \"Свет\"}], \"next\": [\"1\", \"2\"]}")]
    [InlineData("{\"answer\": \"Ответ.\", \"route\": [{\"name\": \"Свет\"}], \"next\": [\"1\", \"2\", \"\"]}")]
    [InlineData("{\"answer\": 5, \"route\": [{\"name\": \"Свет\"}], \"next\": [\"1\", \"2\", \"3\"]}")]
    public void An_answer_off_the_form_is_ai_bad_answer(string text)
    {
        AiBadAnswerException error = Assert.Throws<AiBadAnswerException>(() => RouteAnswerParser.Parse(text));

        Assert.Equal(ProblemCode.AiBadAnswer, error.Code);
    }
}
