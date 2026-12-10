using System.Net;
using System.Text.Json;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 8b (spec B001, clarification 9a): the limit of a question is the setting <c>Atlas:Questions:MaxLength</c>; the validator and
/// the description agree, a value outside 1..10000 stops the service. Rows are checked on the test copy only.
/// </summary>
public sealed class QuestionLimitTests(
    TestDatabase database, Limit500Factory factory) : ScenarioTest(database, factory), IClassFixture<Limit500Factory>
{
    [Fact]
    public async Task The_committed_description_says_1000()
    {
        string inGit = await File.ReadAllTextAsync(
            Path.Combine(TestSettings.ServiceContentRoot, "openapi", "v1.json"), Ct);

        Assert.Equal(1000, MaxLengthOf(inGit));
    }

    [Fact]
    public async Task The_default_service_refuses_1001_characters()
    {
        using var standard = new AtlasFactory();
        using HttpClient client = standard.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/api/questions?dry=true", new { question = new string('я', 1001) }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Вопрос длиннее 1000 знаков.");
    }

    [Fact]
    public async Task The_served_description_follows_the_setting()
    {
        string served = await Client.GetStringAsync("/openapi/v1.json", Ct);

        Assert.Equal(500, MaxLengthOf(served));
    }

    [Fact]
    public async Task A_question_of_the_limit_is_accepted()
    {
        HttpResponseMessage response = await Client.PostAsJsonAsync("/api/questions?dry=true", new { question = new string('я', 500) }, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task A_question_one_longer_is_refused_without_the_ai_and_writes_nothing()
    {
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        // Nothing is recorded for the AI here: had the handler run, the answer would be 502 ai-unavailable, not 400.
        using var noAi = new LimitFactory(500, noAi: true);
        using HttpClient client = noAi.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions", new { question = new string('я', 501) }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Вопрос длиннее 500 знаков.");
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task Spaces_beyond_the_limit_are_too_long_not_empty()
    {
        HttpResponseMessage response = await Client.PostAsJsonAsync("/api/questions?dry=true", new { question = new string(' ', 501) }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Вопрос длиннее 500 знаков.");
    }

    [Fact]
    public async Task Spaces_beyond_the_default_limit_are_too_long_not_empty()
    {
        using var standard = new AtlasFactory();
        using HttpClient client = standard.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/api/questions?dry=true", new { question = new string(' ', 2000) }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Вопрос длиннее 1000 знаков.");
    }

    [Theory]
    [InlineData(0)]
    [InlineData(10001)]
    public void A_limit_outside_one_to_ten_thousand_stops_the_service(int max)
    {
        using var wrong = new LimitFactory(max);

        Exception error = Assert.ThrowsAny<Exception>(() => wrong.CreateClient());

        Assert.Contains("Atlas:Questions:MaxLength", error.ToString(), StringComparison.Ordinal);
    }

    private static int MaxLengthOf(string document)
    {
        JsonElement question = JsonElement.Parse(document).GetProperty("components").GetProperty("schemas")
            .GetProperty("AskQuestionRequest").GetProperty("properties").GetProperty("question");
        return question.GetProperty("maxLength").GetInt32();
    }
}
