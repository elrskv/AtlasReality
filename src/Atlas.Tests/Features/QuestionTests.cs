using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Sky;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>Scenarios 1 and 2 (criteria 9, 12, 13): asking, next questions, the list, a question by its number.</summary>
public sealed class QuestionTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    private const string Tides = "Отчего бывают приливы?";

    [Fact]
    public async Task Asking_a_question_stores_the_answer_route_reconciliation_and_three_next()
    {
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        QuestionView asked = await ReadAsync<QuestionView>(
            await Client.PostAsJsonAsync("/api/questions", new { question = "  Отчего\tбывают   приливы? " }, Ct));

        Assert.Equal(Tides, asked.Question);
        Assert.Equal(["Прилив и отлив", "Гравитация", "Приливные силы", "Луна", "Сизигия"], asked.Route.Select(s => s.Said));
        Assert.All(asked.Route, s => Assert.True(s.KnowledgeId > 0));
        Assert.Equal(3, asked.Next.Count);
        Assert.Equal(Verification.AiCreated, asked.Verification);

        IReadOnlyDictionary<string, long> after = await AtlasRowsAsync();
        Assert.Equal(before["generation"] + 1, after["generation"]);
        Assert.Equal(before["question"] + 4, after["question"]);
        Assert.Equal(before["route_step"] + 5, after["route_step"]);
        Assert.Equal(before["reconciliation"] + 5, after["reconciliation"]);

        Assert.Equivalent(asked, await ReadAsync<QuestionView>(await Client.GetAsync($"/api/questions/{asked.Id}", Ct)));
        List<QuestionSummary> list = await ReadAsync<List<QuestionSummary>>(await Client.GetAsync("/api/questions?size=5", Ct));
        Assert.Equal(asked.Id, list[0].Id);
    }

    [Fact]
    public async Task An_unknown_name_becomes_a_knowledge_outside_the_registry()
    {
        QuestionView asked = await ReadAsync<QuestionView>(
            await Client.PostAsJsonAsync("/api/questions", new { question = "Вопрос с выдуманным знанием" }, Ct));

        RouteStepView created = Assert.Single(asked.Route, s => s.Outcome == ReconciliationOutcome.Created);
        Assert.Equal("Квазикристаллический бублик Эльдорадо", created.Name);
        Assert.True(created.KnowledgeId > 0);
    }

    [Fact]
    public async Task An_answer_off_the_form_is_an_error_and_writes_nothing()
    {
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await Client.PostAsJsonAsync(
            "/api/questions", new { question = "Вопрос, на который ИИ отвечает не по форме" }, Ct);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("ai-bad-answer", await ProblemTypeAsync(response));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_question_longer_than_the_limit_is_refused_by_the_input_check()
    {
        // The attribute check of Minimal API, not the handler: it guards that validation still runs after the endpoints
        // moved into Atlas.Application (ADR 0008).
        HttpResponseMessage response = await Client.PostAsJsonAsync("/api/questions", new { question = new string('я', 1001) }, Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalid-input", await ProblemTypeAsync(response));
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"question\":null}")]
    public async Task A_question_without_text_is_refused_by_the_input_check(string body)
    {
        using var content = new StringContent(body, System.Text.Encoding.UTF8, "application/json");

        HttpResponseMessage response = await Client.PostAsync("/api/questions", content, Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalid-input", await ProblemTypeAsync(response));
    }

    [Theory]
    [InlineData("size=0")]
    [InlineData("size=201")]
    [InlineData("page=0")]
    public async Task A_list_page_out_of_range_is_refused_by_the_input_check(string query)
    {
        HttpResponseMessage response = await Client.GetAsync($"/api/questions?{query}", Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalid-input", await ProblemTypeAsync(response));
    }

    [Fact]
    public async Task A_page_whose_offset_does_not_fit_an_int_is_an_empty_page()
    {
        // (page - 1) * size is above int.MaxValue: it used to overflow into a negative OFFSET and a 500.
        HttpResponseMessage response = await Client.GetAsync("/api/questions?page=10737420&size=200", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty(await ReadAsync<List<QuestionSummary>>(response));
    }

    [Theory]
    [InlineData("")]
    [InlineData(" \t ")]
    public async Task An_empty_question_is_invalid_input(string question)
    {
        HttpResponseMessage response = await Client.PostAsJsonAsync("/api/questions", new { question }, Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalid-input", await ProblemTypeAsync(response));
    }

    [Fact]
    public async Task A_client_that_leaves_while_the_ai_answers_still_gets_its_question_written()
    {
        using (var leave = CancellationTokenSource.CreateLinkedTokenSource(Ct))
        {
            leave.CancelAfter(TimeSpan.FromMilliseconds(300));
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
                Client.PostAsJsonAsync("/api/questions", new { question = "Вопрос, на который ИИ отвечает долго" }, leave.Token));
        }

        for (int attempt = 0; attempt < 50; attempt++)
        {
            List<QuestionSummary> list = await ReadAsync<List<QuestionSummary>>(await Client.GetAsync("/api/questions?size=3", Ct));
            if (list.Exists(q => q.Question == "Вопрос, на который ИИ отвечает долго"))
            {
                return;
            }

            await Task.Delay(200, Ct);
        }
        Assert.Fail("the question was not written after the client left");
    }

    [Fact]
    public async Task The_same_next_question_asked_twice_at_once_is_two_questions()
    {
        QuestionView first = await ReadAsync<QuestionView>(await Client.PostAsJsonAsync("/api/questions", new { question = Tides }, Ct));

        // Both requests leave before either answer is awaited, so both read the suggestion as not asked.
        Task<HttpResponseMessage> one = Client.PostAsync($"/api/questions/{first.Id}/next/3", null, Ct);
        Task<HttpResponseMessage> two = Client.PostAsync($"/api/questions/{first.Id}/next/3", null, Ct);
        await Task.WhenAll(one, two);
        QuestionView[] answers = new[] { await ReadAsync<QuestionView>(await one), await ReadAsync<QuestionView>(await two) };

        Assert.NotEqual(answers[0].Id, answers[1].Id);
        Assert.All(answers, a => Assert.Equal(first.Next[2], a.Question));
        Assert.All(answers, a => Assert.NotEmpty(a.Route));
    }

    [Fact]
    public async Task A_next_question_gets_its_own_constellation_and_asked_again_is_a_new_question()
    {
        QuestionView first = await ReadAsync<QuestionView>(await Client.PostAsJsonAsync("/api/questions", new { question = Tides }, Ct));

        QuestionView next = await ReadAsync<QuestionView>(await Client.PostAsync($"/api/questions/{first.Id}/next/2", null, Ct));
        QuestionView again = await ReadAsync<QuestionView>(await Client.PostAsync($"/api/questions/{first.Id}/next/2", null, Ct));

        Assert.Equal(first.Next[1], next.Question);
        Assert.NotEmpty(next.Route);
        Assert.Equal(next.Question, again.Question);
        Assert.NotEqual(next.Id, again.Id);
        Assert.Equal(first.Next, (await ReadAsync<QuestionView>(await Client.GetAsync($"/api/questions/{first.Id}", Ct))).Next);

        // Each answered next question is a constellation of its own on the sky.
        SkySnapshot sky = await ReadAsync<SkySnapshot>(await Client.GetAsync("/api/sky", Ct));
        foreach (QuestionView answered in new[] { next, again })
        {
            Assert.Equal(
                answered.Route.Select(s => s.KnowledgeId), Assert.Single(sky.Constellations, c => c.QuestionId == answered.Id).Steps);
        }
    }

    [Theory]
    [InlineData(0)]
    [InlineData(4)]
    public async Task There_are_three_next_questions(int n)
    {
        QuestionView first = await ReadAsync<QuestionView>(await Client.PostAsJsonAsync("/api/questions", new { question = Tides }, Ct));

        HttpResponseMessage response = await Client.PostAsync($"/api/questions/{first.Id}/next/{n}", null, Ct);

        Assert.Equal("invalid-input", await ProblemTypeAsync(response));
    }

    [Fact]
    public async Task An_unknown_question_is_not_found()
    {
        HttpResponseMessage response = await Client.GetAsync("/api/questions/2000000000", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("not-found", await ProblemTypeAsync(response));
    }
}
