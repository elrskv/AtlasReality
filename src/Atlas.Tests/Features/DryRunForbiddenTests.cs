using System.Net;
using System.Text;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Travel;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 18 (spec B001 1.4, clarifications 28, 29; plan 1.4, answers Q1, Q2, Q11): on a database without the mark of a copy every
/// address that takes <c>dry</c> refuses <c>dry=true</c> with 403 <c>dry-run-forbidden</c> before the number of the submission, the
/// validation and the command; nothing is asked of the AI and nothing is written. The test database carries the mark, so the database
/// without it is played by a probe in place of the source of the comment.
/// </summary>
public sealed class DryRunForbiddenTests : SubmissionScenario, IClassFixture<NoMarkGatedFactory>
{
    private const string Title = "Пробный прогон запрещён";
    private const string Detail = "Пробный прогон разрешён только на копии базы.";

    public DryRunForbiddenTests(TestDatabase database, NoMarkGatedFactory factory)
        : base(database, factory) => factory.Mark.Comment = null;

    [Fact]
    public async Task A_new_question_with_dry_is_refused_and_nothing_happens()
    {
        var key = Guid.NewGuid();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await AskAsync(Fresh(), key, "?dry=true");

        await AssertRefusedAsync(response);
        await AssertNothingHappenedAsync(before, key);
    }

    [Fact]
    public async Task A_suggested_question_with_dry_is_refused_and_nothing_happens()
    {
        (int question, int n, _) = await UnaskedSuggestionAsync();
        var key = Guid.NewGuid();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await AskNextAsync(question, n, key, "?dry=true");

        await AssertRefusedAsync(response);
        await AssertNothingHappenedAsync(before, key);
    }

    [Fact]
    public async Task A_flight_with_dry_is_refused_and_nothing_happens()
    {
        int star = await UnvisitedAsync();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await Client.PostAsJsonAsync("/api/trail/flights?dry=true", new { to = star }, Ct);

        await AssertRefusedAsync(response);
        await AssertNothingHappenedAsync(before, null);
        // The trail did not move either.
        Assert.Null((await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct))).StandingAt);
    }

    [Fact]
    public async Task A_step_back_with_dry_is_refused_though_it_writes_only_the_trail()
    {
        int star = await UnvisitedAsync();
        int second = await UnvisitedAsync(1);
        await Client.PostAsJsonAsync("/api/trail/flights", new { to = star }, Ct);
        await Client.PostAsJsonAsync("/api/trail/flights", new { to = second }, Ct);

        HttpResponseMessage response = await Client.PostAsync("/api/trail/back?dry=true", null, Ct);

        await AssertRefusedAsync(response);
        Assert.Equal(second, (await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct))).StandingAt);
    }

    // The card addresses of B003 take dry too (clarification 29: every address that takes it). The refusal comes before the command, so
    // a knowledge without a card is refused 403 here, not answered 404 card-missing or, for the check, 409 verification-off.
    [Theory]
    [InlineData("card")]
    [InlineData("card/more")]
    [InlineData("card/verification")]
    public async Task A_card_address_with_dry_is_refused_and_nothing_happens(string address)
    {
        int knowledge = await UnvisitedAsync();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await Client.PostAsync($"/api/knowledge/{knowledge}/{address}?dry=true", null, Ct);

        await AssertRefusedAsync(response);
        await AssertNothingHappenedAsync(before, null);
    }

    [Theory]
    [InlineData("?dry=TRUE")]
    [InlineData("?dry=True")]
    public async Task Dry_is_true_in_any_case(string query)
    {
        HttpResponseMessage response = await AskAsync(Fresh(), null, query);

        await AssertRefusedAsync(response);
    }

    [Fact]
    public async Task The_refusal_comes_before_the_number_of_the_submission_whatever_state_the_number_is_in()
    {
        var recorded = Guid.NewGuid();
        string text = Fresh();
        await InsertQuestionAsync(recorded, FingerprintOf(text), text);
        var taken = Guid.NewGuid();
        string other = Fresh("Другой");
        await InsertQuestionAsync(taken, FingerprintOf(other), other);
        var running = Guid.NewGuid();
        var gate = new Gate();
        Hooks.AiBefore = (_, ct) => gate.PassAsync(ct);
        Task<HttpResponseMessage> first = AskAsync(Fresh("В работе"), running);
        await gate.ReachedAsync();

        // A number already recorded with this text, a number taken by another text, a number in work, a text over the limit and a
        // number that is no UUID: all of them the same 403, not a 200, 422, 409 or 400.
        HttpResponseMessage again = await AskAsync(text, recorded, "?dry=true");
        HttpResponseMessage mismatch = await AskAsync(Fresh("Третий"), taken, "?dry=true");
        HttpResponseMessage busy = await AskAsync(Fresh("В работе"), running, "?dry=true");
        HttpResponseMessage tooLong = await AskAsync(new string('а', QuestionOptions.DefaultMaxLength + 1), null, "?dry=true");
        HttpResponseMessage notUuid = await AskAsync(Fresh(), null, "?dry=true", header: "not-a-uuid");
        gate.Open();
        await first;

        foreach (HttpResponseMessage response in new[] { again, mismatch, busy, tooLong, notUuid })
        {
            await AssertRefusedAsync(response);
        }
    }

    [Fact]
    public async Task A_body_of_the_wrong_form_is_a_bad_request_before_the_refusal()
    {
        using var content = new StringContent("{", Encoding.UTF8, "application/json");

        HttpResponseMessage response = await Client.PostAsync("/api/questions?dry=true", content, Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    // The checks of the body's attributes ([Required] on the question) are part of reading the request, like the JSON itself (plan 1.4,
    // answer Q1): a body without a question is a 400 before the refusal.
    [Theory]
    [InlineData("{}")]
    [InlineData("{\"question\":null}")]
    public async Task A_body_without_a_question_is_a_bad_request_before_the_refusal(string body)
    {
        using var content = new StringContent(body, Encoding.UTF8, "application/json");

        HttpResponseMessage response = await Client.PostAsync("/api/questions?dry=true", content, Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task A_value_of_dry_that_is_no_boolean_is_a_bad_request_before_the_refusal()
    {
        HttpResponseMessage response = await AskAsync(Fresh(), null, "?dry=1");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("?dry=false")]
    [InlineData("")]
    public async Task The_same_request_without_dry_is_an_ordinary_write(string query)
    {
        HttpResponseMessage response = await AskAsync(Fresh(), null, query);

        QuestionView asked = await OkAsync(response);
        Assert.True(await CountAsync("question", $"id = {asked.Id} AND asked_at IS NOT NULL") == 1);
    }

    [Fact]
    public async Task A_read_does_not_take_dry_and_is_not_refused()
    {
        HttpResponseMessage response = await Client.GetAsync("/api/trail?dry=true", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static async Task AssertRefusedAsync(HttpResponseMessage response) =>
        await Expect.AssertAsync(response, HttpStatusCode.Forbidden, "dry-run-forbidden", Title, Detail);

    // No row was added or changed, the AI was not asked, and the number of the submission was not kept.
    private async Task AssertNothingHappenedAsync(IReadOnlyDictionary<string, long> before, Guid? key)
    {
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.Equal(0, Hooks.AiCalls);
        if (key is { } number)
        {
            Assert.Equal(HttpStatusCode.NotFound, (await FindAsync(number)).StatusCode);
        }
    }
}

/// <summary>
/// Criterion 21, the instance side (spec B001 1.4, clarification 28; plan 1.4, answer Q10): a failed read of the mark is a 500 and not
/// remembered, the next request reads again and decides; the answer read is remembered until restart, "a copy" and "not a copy" alike.
/// Each test has an instance of its own: the answer is kept per instance.
/// </summary>
public sealed class DryRunMarkReadTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_failed_read_is_500_the_next_request_reads_again_and_the_answer_is_then_remembered()
    {
        await using var factory = new NoMarkFactory();
        factory.Mark.FailNext(1);
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage failed = await client.PostAsync("/api/trail/back?dry=true", null, Ct);
        HttpResponseMessage decided = await client.PostAsync("/api/trail/back?dry=true", null, Ct);
        HttpResponseMessage remembered = await client.PostAsync("/api/trail/back?dry=true", null, Ct);

        await Expect.AssertAsync(failed, HttpStatusCode.InternalServerError, "unexpected", "Неожиданная ошибка", Expect.Any);
        await Expect.AssertAsync(decided, HttpStatusCode.Forbidden, "dry-run-forbidden", "Пробный прогон запрещён", Expect.Any);
        await Expect.AssertAsync(remembered, HttpStatusCode.Forbidden, "dry-run-forbidden", "Пробный прогон запрещён", Expect.Any);
        Assert.Equal(2, factory.Mark.Reads);
    }

    [Fact]
    public async Task A_copy_is_read_once_and_the_dry_run_goes_on()
    {
        await using var factory = new NoMarkFactory();
        factory.Mark.Comment = "copy of atlas_seed made by New-Copy.ps1";
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage first = await client.PostAsync("/api/trail/back?dry=true", null, Ct);
        HttpResponseMessage second = await client.PostAsync("/api/trail/back?dry=true", null, Ct);

        // Past the refusal the command runs: an empty trail has nothing behind it.
        await Expect.AssertAsync(first, HttpStatusCode.Conflict, "nothing-behind", "Позади ничего нет", Expect.Any);
        await Expect.AssertAsync(second, HttpStatusCode.Conflict, "nothing-behind", "Позади ничего нет", Expect.Any);
        Assert.Equal(1, factory.Mark.Reads);
    }

    [Theory]
    [InlineData("copy of atlas_seed made by New-Copy.ps1 ")]
    [InlineData("Copy of atlas_seed made by New-Copy.ps1")]
    public async Task A_comment_that_differs_in_a_space_or_in_case_is_not_a_copy(string comment)
    {
        await using var factory = new NoMarkFactory();
        factory.Mark.Comment = comment;
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/trail/back?dry=true", null, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.Forbidden, "dry-run-forbidden", "Пробный прогон запрещён", Expect.Any);
    }

    [Fact]
    public async Task A_request_without_dry_never_reads_the_mark()
    {
        await using var factory = new NoMarkFactory();
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/trail/back", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(0, factory.Mark.Reads);
    }
}
