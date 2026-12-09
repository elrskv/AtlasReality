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
        var result = RouteAnswerParser.Parse(Good);

        Assert.True(result.IsOk);
        Assert.Equal("Ответ.", result.Value.Answer);
        Assert.Equal([new RouteAnswerStep("Свет", "Начало."), new RouteAnswerStep("Фотон", "")], result.Value.Route);
        Assert.Equal(3, result.Value.Next.Count);
    }

    [Fact]
    public void A_code_fence_around_the_object_is_forgiven() =>
        Assert.True(RouteAnswerParser.Parse("```json\n" + Good + "\n```").IsOk);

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
        var result = RouteAnswerParser.Parse(text);

        Assert.False(result.IsOk);
        Assert.Equal(ProblemCode.AiBadAnswer, result.Failure!.Code);
    }
}
