using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 15a (spec B001 1.3, clarification 17; ADR 0010): the number of a submission in <c>Idempotency-Key</c> through HTTP, on the
/// test copy. The AI is the test's own and counts its calls; the questions are fresh texts, so every test finds only its own rows.
/// </summary>
public sealed class SubmissionTests(TestDatabase database, GatedFactory factory)
    : SubmissionScenario(database, factory), IClassFixture<GatedFactory>
{
    // TD-36, probe 031: for a number the server has not given out yet pg_xact_status raises "is in the future" (after a crash, the
    // number of a lost transaction is such one); the reader answers that the server does not know it.
    [Fact]
    public async Task A_transaction_number_in_the_future_is_unknown_to_the_server_and_not_an_error()
    {
        long future = await ScalarAsync<long>("SELECT txid_current()") + 1_000_000;
        using IServiceScope scope = Factory.Services.CreateScope();

        CommitState state = await scope.ServiceProvider.GetRequiredService<ISubmissionReader>().StatusAsync(future, Ct);

        Assert.Equal(CommitState.Unknown, state);
    }

    [Fact]
    public async Task A_numbered_question_is_written_with_its_number_and_fingerprint_and_found_by_the_number()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        QuestionView asked = await OkAsync(await AskAsync(text, key));

        Assert.Equal(1, Hooks.AiCalls);
        IReadOnlyDictionary<string, long> after = await AtlasRowsAsync();
        Assert.Equal(before["question"] + 4, after["question"]);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}' AND id = {asked.Id}"));
        Assert.Equal(FingerprintOf(text),
            await ScalarAsync<string>($"SELECT submission_fingerprint FROM atlas.question WHERE id = {asked.Id}"));

        HttpResponseMessage found = await FindAsync(key);
        Assert.Equal(HttpStatusCode.OK, found.StatusCode);
        AssertNoStore(found);
        Assert.Equivalent(asked, await ReadAsync<QuestionView>(found));
    }

    [Fact]
    public async Task A_retry_with_the_same_number_gives_the_same_question_without_the_ai_and_without_new_rows()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        QuestionView asked = await OkAsync(await AskAsync(text, key));
        IReadOnlyDictionary<string, long> written = await AtlasRowsAsync();

        QuestionView again = await OkAsync(await AskAsync(text, key));
        // Differing only in the white space, the case of the digits of the number, and invisible characters: the same question.
        QuestionView spaced = await OkAsync(await AskAsync("  " + text.Replace(" ", "  ", StringComparison.Ordinal) + "\n", key));
        QuestionView upper = await OkAsync(await AskAsync(text, null, header: key.ToString().ToUpperInvariant()));

        Assert.Equivalent(asked, again);
        Assert.Equal(asked.Id, spaced.Id);
        Assert.Equal(asked.Id, upper.Id);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(written, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_text_in_nfd_and_with_zero_width_characters_is_the_same_submission()
    {
        var key = Guid.NewGuid();
        string text = Fresh("Почему й");
        QuestionView asked = await OkAsync(await AskAsync(text, key));

        string other = text.Normalize(System.Text.NormalizationForm.FormD).Replace("Почему", "По​чему", StringComparison.Ordinal);
        QuestionView again = await OkAsync(await AskAsync(other, key));

        Assert.Equal(asked.Id, again.Id);
        Assert.Equal(1, Hooks.AiCalls);
    }

    [Fact]
    public async Task Another_text_with_a_written_number_is_a_mismatch_and_the_ai_is_not_asked()
    {
        var key = Guid.NewGuid();
        await OkAsync(await AskAsync(Fresh(), key));
        IReadOnlyDictionary<string, long> written = await AtlasRowsAsync();

        HttpResponseMessage other = await AskAsync(Fresh("Совсем другой"), key);

        await Expect.AssertAsync(other, (HttpStatusCode)422, "submission-mismatch", "Номер отправки занят",
            "Этот номер отправки уже занят другим вопросом.");
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(written, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_next_question_with_the_number_of_an_own_question_is_a_mismatch()
    {
        var key = Guid.NewGuid();
        QuestionView asked = await OkAsync(await AskAsync(Fresh(), key));

        HttpResponseMessage next = await AskNextAsync(asked.Id, 1, key);

        await Expect.AssertAsync(next, (HttpStatusCode)422, "submission-mismatch", "Номер отправки занят", Expect.Any);
        Assert.Equal(1, Hooks.AiCalls);
    }

    [Fact]
    public async Task A_next_question_is_retried_by_its_number_and_another_number_of_it_is_a_mismatch()
    {
        QuestionView parent = await OkAsync(await AskAsync(Fresh(), null));
        var key = Guid.NewGuid();
        QuestionView asked = await OkAsync(await AskNextAsync(parent.Id, 2, key));
        IReadOnlyDictionary<string, long> written = await AtlasRowsAsync();

        QuestionView again = await OkAsync(await AskNextAsync(parent.Id, 2, key));
        HttpResponseMessage otherNumber = await AskNextAsync(parent.Id, 3, key);
        HttpResponseMessage otherQuestion = await AskNextAsync(parent.Id + 1000000, 2, key);

        Assert.Equal(asked.Id, again.Id);
        Assert.Equal(2, Hooks.AiCalls);
        Assert.Equal(written, await AtlasRowsAsync());
        await Expect.AssertAsync(otherNumber, (HttpStatusCode)422, "submission-mismatch", "Номер отправки занят", Expect.Any);
        await Expect.AssertAsync(otherQuestion, (HttpStatusCode)422, "submission-mismatch", "Номер отправки занят", Expect.Any);
        // The suggestion asked by number 2 is the one the number stands for.
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }

    [Fact]
    public async Task Two_requests_at_once_with_one_number_ask_the_ai_once_and_the_second_is_in_progress()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var gate = new Gate();
        Hooks.AiBefore = (_, ct) => gate.PassAsync(ct);

        Task<HttpResponseMessage> first = AskAsync(text, key);
        await gate.ReachedAsync();
        HttpResponseMessage second = await AskAsync(text, key);
        HttpResponseMessage found = await FindAsync(key);
        HttpResponseMessage other = await AskAsync(Fresh("Другой"), key);

        await Expect.AssertAsync(second, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется",
            "Ответ на этот вопрос ещё пишется.");
        await Expect.AssertAsync(found, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется", Expect.Any);
        AssertNoStore(found);
        await Expect.AssertAsync(other, (HttpStatusCode)422, "submission-mismatch", "Номер отправки занят", Expect.Any);
        gate.Open();
        QuestionView asked = await OkAsync(await first);
        HttpResponseMessage done = await FindAsync(key);

        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(asked.Id, (await ReadAsync<QuestionView>(done)).Id);
        AssertNoStore(done);
    }

    [Fact]
    public async Task Two_requests_at_once_for_one_next_question_with_one_number_ask_the_ai_once_and_the_second_is_in_progress()
    {
        QuestionView parent = await OkAsync(await AskAsync(Fresh(), null));
        var key = Guid.NewGuid();
        var gate = new Gate();
        Hooks.AiBefore = (_, ct) => gate.PassAsync(ct);

        Task<HttpResponseMessage> first = AskNextAsync(parent.Id, 1, key);
        await gate.ReachedAsync();
        HttpResponseMessage second = await AskNextAsync(parent.Id, 1, key);
        gate.Open();
        QuestionView asked = await OkAsync(await first);

        await Expect.AssertAsync(second, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется", Expect.Any);
        // The first question of the test and the one next question.
        Assert.Equal(2, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}' AND id = {asked.Id}"));
    }

    [Fact]
    public async Task A_retry_with_the_same_number_after_the_service_restarts_gives_the_written_question_without_the_ai()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        QuestionView asked = await OkAsync(await AskAsync(text, key));

        // A new host on the same database: nothing of the first one is left in memory (the lock of the numbers included).
        await using var restarted = new GatedFactory();
        restarted.Hooks.Reset();
        using HttpClient client = restarted.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/questions")
        {
            Content = new StringContent(AskJson(text), System.Text.Encoding.UTF8, "application/json"),
        };
        request.Headers.Add("Idempotency-Key", key.ToString());
        QuestionView again = await OkAsync(await client.SendAsync(request, Ct));

        Assert.Equal(asked.Id, again.Id);
        Assert.Equal(0, restarted.Hooks.AiCalls);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }

    [Fact]
    public async Task A_client_that_leaves_finds_its_answer_by_the_number_first_pending_then_written()
    {
        var key = Guid.NewGuid();
        var gate = new Gate();
        Hooks.AiBefore = (_, ct) => gate.PassAsync(ct);
        using var leave = CancellationTokenSource.CreateLinkedTokenSource(Ct);

        Task<HttpResponseMessage> first = SendWithTokenAsync(AskJson(Fresh()), key, leave.Token);
        await gate.ReachedAsync();
        await leave.CancelAsync();

        // The test server may hold the abandoned call until the service answers: the service must not depend on it.
        Assert.Equal(HttpStatusCode.Conflict, (await FindAsync(key)).StatusCode);
        gate.Open();
        await Task.WhenAny(first);
        HttpResponseMessage found = await UntilAsync(key, HttpStatusCode.OK);
        AssertNoStore(found);
        Assert.Equal(1, Hooks.AiCalls);
    }

    [Fact]
    public async Task An_answer_off_the_form_leaves_no_number_and_a_retry_asks_the_ai_again()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        Hooks.Answers[text] = "Конечно! Вот ответ: приливы — это интересно.";

        HttpResponseMessage failed = await AskAsync(text, key);

        Assert.Equal(HttpStatusCode.BadGateway, failed.StatusCode);
        HttpResponseMessage nothing = await FindAsync(key);
        Assert.Equal(HttpStatusCode.NotFound, nothing.StatusCode);
        AssertNoStore(nothing);
        await Expect.AssertAsync(nothing, HttpStatusCode.NotFound, "not-found", "Не найдено", "Вопроса с таким номером отправки нет.");

        Hooks.Answers.Clear();
        QuestionView asked = await OkAsync(await AskAsync(text, key));

        Assert.Equal(2, Hooks.AiCalls);
        Assert.True(asked.Id > 0);
    }

    [Fact]
    public async Task A_dry_run_with_a_new_number_does_not_remember_it()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        QuestionView dry = await OkAsync(await AskAsync(text, key, "?dry=true"));

        Assert.True(dry.Id > 0);
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await FindAsync(key)).StatusCode);
        // A retry is a new run, not an answer from the first one.
        await OkAsync(await AskAsync(text, key, "?dry=true"));
        Assert.Equal(2, Hooks.AiCalls);
    }

    [Fact]
    public async Task A_dry_run_with_a_number_that_a_normal_request_wrote_answers_with_the_written_question()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        QuestionView written = await OkAsync(await AskAsync(text, key));

        QuestionView dry = await OkAsync(await AskAsync(text, key, "?dry=true"));
        HttpResponseMessage other = await AskAsync(Fresh("Другой"), key, "?dry=true");

        Assert.Equal(written.Id, dry.Id);
        Assert.Equal(1, Hooks.AiCalls);
        await Expect.AssertAsync(other, (HttpStatusCode)422, "submission-mismatch", "Номер отправки занят", Expect.Any);
    }

    [Theory]
    [InlineData("not-a-uuid")]
    [InlineData("12345")]
    [InlineData("{6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5}")]
    [InlineData("6f1c2d3e4a5b4c6d8e7f90a1b2c3d4e5")]
    public async Task A_number_that_is_not_a_uuid_is_invalid_input_and_the_ai_is_not_asked(string number)
    {
        HttpResponseMessage response = await AskAsync(Fresh(), null, header: number);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос",
            "Номер отправки должен быть UUID.");
        Assert.Equal(0, Hooks.AiCalls);
        HttpResponseMessage next = await AskNextAsyncWithHeader(number);
        await Expect.AssertAsync(next, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Номер отправки должен быть UUID.");
    }

    [Theory]
    [InlineData("not-a-uuid")]
    [InlineData("12345")]
    [InlineData("{6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5}")]
    [InlineData("(6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5)")]
    [InlineData("6f1c2d3e4a5b4c6d8e7f90a1b2c3d4e5")]
    public async Task A_number_that_is_not_a_uuid_in_the_lookup_is_invalid_input_and_never_cached(string number)
    {
        HttpResponseMessage response = await Client.GetAsync($"/api/questions/by-submission/{Uri.EscapeDataString(number)}", Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос",
            "Номер отправки должен быть UUID.");
        AssertNoStore(response);
    }

    [Fact]
    public async Task The_lookup_takes_a_number_in_upper_case_like_the_header_does()
    {
        var key = Guid.NewGuid();
        QuestionView asked = await OkAsync(await AskAsync(Fresh(), key));

        HttpResponseMessage found = await Client.GetAsync($"/api/questions/by-submission/{key.ToString().ToUpperInvariant()}", Ct);

        Assert.Equal(asked.Id, (await ReadAsync<QuestionView>(found)).Id);
    }

    [Fact]
    public async Task Without_a_number_two_equal_questions_are_still_two_questions()
    {
        string text = Fresh();

        QuestionView one = await OkAsync(await AskAsync(text, null));
        QuestionView two = await OkAsync(await AskAsync(text, null));

        Assert.NotEqual(one.Id, two.Id);
        Assert.Equal(2, Hooks.AiCalls);
    }

    [Fact]
    public async Task A_lone_surrogate_in_the_text_is_not_a_server_error()
    {
        var key = Guid.NewGuid();
        // JSON with a lone surrogate escape: either the body is refused as unreadable or the character becomes U+FFFD; never a 500.
        string json = "{\"question\":\"Почему \\ud800 " + Guid.NewGuid().ToString("N") + "?\"}";

        HttpResponseMessage first = await SendAsync(HttpMethod.Post, "/api/questions", key, null, json);
        HttpResponseMessage again = await SendAsync(HttpMethod.Post, "/api/questions", key, null, json);

        Assert.True((int)first.StatusCode < 500, $"{(int)first.StatusCode}");
        Assert.Equal(first.StatusCode, again.StatusCode);
    }

    [Fact]
    public async Task A_number_nobody_used_is_not_found_and_is_never_cached()
    {
        HttpResponseMessage response = await FindAsync(Guid.NewGuid());

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Вопроса с таким номером отправки нет.");
        AssertNoStore(response);
    }

    private static string AskJson(string text) => System.Text.Json.JsonSerializer.Serialize(new { question = text });

    private async Task<HttpResponseMessage> SendWithTokenAsync(string json, Guid key, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/questions")
        {
            Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json"),
        };
        request.Headers.Add("Idempotency-Key", key.ToString());
        return await Client.SendAsync(request, token);
    }

    private Task<HttpResponseMessage> AskNextAsyncWithHeader(string number) =>
        SendAsync(HttpMethod.Post, "/api/questions/1/next/1", null, number, null);
}
