using System.Text.RegularExpressions;
using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Application.Features.Stars;
using Atlas.Infrastructure.Ai;
using Atlas.Infrastructure.Settings;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Ai;

public sealed class ReplayGatewayTests(AtlasFactory factory) : IClassFixture<AtlasFactory>, IDisposable
{
    private static readonly string[] Families = ["structure", "cause", "explanation", "history", "application", "kinship_dispute"];

    private readonly List<string> _folders = [];

    private IAiGateway Gateway => factory.Services.GetRequiredService<IAiGateway>();

    public void Dispose()
    {
        foreach (string folder in _folders)
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    [Fact]
    public async Task Every_recorded_file_of_the_catalogue_is_in_the_table_of_its_readme()
    {
        string readme = await File.ReadAllTextAsync(Path.Combine(TestSettings.ReplayDir, "README.md"), Ct);

        string[] missing = [.. Directory.EnumerateFiles(TestSettings.ReplayDir, "*.json")
            .Select(Path.GetFileName)
            .OfType<string>()
            .Where(name => !readme.Contains($"`{name}`", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal)];

        Assert.Empty(missing);
    }

    [Fact]
    public async Task A_file_for_the_scenario_more_does_not_answer_a_card_and_the_other_way_round()
    {
        ReplayGateway gateway = Make(
            new ManualTimeProvider(),
            ("card-a.json", """{"key": "*", "version": "more", "text": "M"}"""),
            ("card-b.json", """{"key": "*", "version": "card", "text": "C"}"""));

        Assert.Equal("C", (await gateway.AskAsync(CardRequest("Звезда", "card"), Ct)).Text);
        Assert.Equal("M", (await gateway.AskAsync(CardRequest("Звезда", "more"), Ct)).Text);
        // A request that names no scenario is not answered by a file that is for one.
        await Assert.ThrowsAsync<AiUnavailableException>(() => gateway.AskAsync(CardRequest("Звезда", null), Ct));
    }

    [Fact]
    public async Task A_file_without_a_version_answers_both_scenarios()
    {
        ReplayGateway gateway = Make(new ManualTimeProvider(), ("card-any.json", """{"key": "*", "text": "A"}"""));

        Assert.Equal("A", (await gateway.AskAsync(CardRequest("Звезда", "card"), Ct)).Text);
        Assert.Equal("A", (await gateway.AskAsync(CardRequest("Звезда", "more"), Ct)).Text);
    }

    [Fact]
    public async Task The_choice_goes_by_key_and_scenario_then_key_then_any_and_scenario_then_any()
    {
        ReplayGateway gateway = Make(
            new ManualTimeProvider(),
            ("card-1.json", """{"key": "*", "text": "any-open"}"""),
            ("card-2.json", """{"key": "*", "version": "card", "text": "any-card"}"""),
            ("card-3.json", """{"key": "Звезда", "text": "key-open"}"""),
            ("card-4.json", """{"key": "Звезда", "version": "card", "text": "key-card"}"""));

        Assert.Equal("key-card", (await gateway.AskAsync(CardRequest("Звезда", "card"), Ct)).Text);
        Assert.Equal("key-open", (await gateway.AskAsync(CardRequest("Звезда", "more"), Ct)).Text);
        Assert.Equal("any-card", (await gateway.AskAsync(CardRequest("Другая", "card"), Ct)).Text);
        Assert.Equal("any-open", (await gateway.AskAsync(CardRequest("Другая", "more"), Ct)).Text);
    }

    [Fact]
    public async Task A_new_version_string_of_the_request_does_not_change_the_choice()
    {
        ReplayGateway gateway = Make(
            new ManualTimeProvider(),
            ("card-a.json", """{"key": "*", "version": "card", "text": "C"}"""),
            ("card-b.json", """{"key": "*", "version": "more", "text": "M"}"""));

        AiReply first = await gateway.AskAsync(CardRequest("Звезда", "card"), Ct);
        AiReply second = await gateway.AskAsync(CardRequest("Звезда", "card") with { PromptVersion = "product-card-2" }, Ct);

        Assert.Equal("C", first.Text);
        Assert.Equal(first.Text, second.Text);
    }

    [Fact]
    public async Task Answers_come_one_to_a_call_in_order_and_the_last_one_repeats()
    {
        ReplayGateway gateway = Make(
            new ManualTimeProvider(),
            ("card-retry.json", """{"key": "Звезда", "answers": [{"text": "first"}, {"text": {"x": 1}}, {"text": "last"}]}"""));

        string[] texts = new string[5];
        for (int i = 0; i < texts.Length; i++)
        {
            texts[i] = (await gateway.AskAsync(CardRequest("Звезда", "card"), Ct)).Text;
        }

        Assert.Equal(["first", """{"x": 1}""", "last", "last", "last"], texts);
    }

    [Fact]
    public async Task Each_file_counts_its_own_calls()
    {
        ReplayGateway gateway = Make(
            new ManualTimeProvider(),
            ("card-a.json", """{"key": "А", "answers": [{"text": "a1"}, {"text": "a2"}]}"""),
            ("card-b.json", """{"key": "Б", "answers": [{"text": "b1"}, {"text": "b2"}]}"""));

        Assert.Equal("a1", (await gateway.AskAsync(CardRequest("А", "card"), Ct)).Text);
        Assert.Equal("b1", (await gateway.AskAsync(CardRequest("Б", "card"), Ct)).Text);
        Assert.Equal("a2", (await gateway.AskAsync(CardRequest("А", "card"), Ct)).Text);
    }

    [Fact]
    public async Task An_answer_that_takes_longer_than_the_limit_is_a_timeout_at_the_limit()
    {
        var clock = new ManualTimeProvider();
        ReplayGateway gateway = Make(clock, ("card-timeout.json", """{"key": "Звезда", "delayMs": 185000, "text": "late"}"""));
        Task<AiReply> asked = gateway.AskAsync(CardRequest("Звезда", "card"), Ct);
        await WaitForTimersAsync(clock, 2);

        clock.Advance(TimeSpan.FromSeconds(179));
        Assert.False(asked.IsCompleted);
        clock.Advance(TimeSpan.FromSeconds(1));

        await Assert.ThrowsAsync<AiTimeoutException>(() => asked);
    }

    [Fact]
    public async Task An_answer_within_the_limit_comes_when_its_delay_has_passed()
    {
        var clock = new ManualTimeProvider();
        ReplayGateway gateway = Make(clock, ("card-slow.json", """{"key": "Звезда", "delayMs": 20000, "text": "slow"}"""));
        Task<AiReply> asked = gateway.AskAsync(CardRequest("Звезда", "card"), Ct);
        await WaitForTimersAsync(clock, 2);

        clock.Advance(TimeSpan.FromSeconds(19));
        Assert.False(asked.IsCompleted);
        clock.Advance(TimeSpan.FromSeconds(1));

        AiReply reply = await asked;
        Assert.Equal("slow", reply.Text);
        Assert.Equal(20000, reply.DurationMs);
    }

    [Fact]
    public async Task A_caller_that_leaves_is_a_cancellation_not_a_timeout()
    {
        var clock = new ManualTimeProvider();
        ReplayGateway gateway = Make(clock, ("card-slow.json", """{"key": "Звезда", "delayMs": 20000, "text": "slow"}"""));
        using var caller = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        Task<AiReply> asked = gateway.AskAsync(CardRequest("Звезда", "card"), caller.Token);
        await WaitForTimersAsync(clock, 2);

        await caller.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => asked);
    }

    [Fact]
    public async Task A_missing_answer_is_unavailable()
    {
        ReplayGateway gateway = Make(new ManualTimeProvider(), ("card-a.json", """{"key": "Другая", "text": "x"}"""));

        await Assert.ThrowsAsync<AiUnavailableException>(() => gateway.AskAsync(CardRequest("Звезда", "card"), Ct));
    }

    [Fact]
    public async Task A_dollar_number_in_a_recorded_check_becomes_the_link_of_that_place_in_the_order_of_the_compass()
    {
        ReplayGateway gateway = Make(
            new ManualTimeProvider(),
            (
                "verify-a.json",
                """{"key": "*", "text": {"links": [{"id": "$1", "action": "drop"}, {"id": "$3", "action": "drop"}]}}"""));
        AiRequest request = VerifyRequest("Звезда") with { ReplayLinkIds = [501, 502, 503] };

        AiReply reply = await gateway.AskAsync(request, Ct);

        using var document = System.Text.Json.JsonDocument.Parse(reply.Text);
        int[] ids = [.. document.RootElement.GetProperty("links").EnumerateArray().Select(l => l.GetProperty("id").GetInt32())];
        Assert.Equal([501, 503], ids);
    }

    [Fact]
    public async Task A_dollar_number_is_found_in_the_object_the_parser_of_the_check_reads_with_words_and_a_reference_before_it()
    {
        ReplayGateway gateway = Make(
            new ManualTimeProvider(),
            (
                "verify-a.json",
                """
                {"key": "*",
                 "text": "Итог проверки [1]: {\"fixes\": [], \"links\": [{\"id\": \"$1\", \"action\": \"drop\"}], \"corrections\": []}"}
                """));

        AiReply reply = await gateway.AskAsync(VerifyRequest("Звезда") with { ReplayLinkIds = [501, 502] }, Ct);

        Assert.StartsWith("Итог проверки [1]: ", reply.Text, StringComparison.Ordinal);
        VerifyAnswer answer = VerifyAnswerParser.Parse(reply.Text, [501, 502]);
        Assert.Equal(501, Assert.Single(answer.Links).Id);
    }

    [Fact]
    public async Task A_dollar_number_outside_the_list_stays_as_it_is()
    {
        ReplayGateway gateway = Make(
            new ManualTimeProvider(),
            ("verify-a.json", """{"key": "*", "text": "{\"links\": [{\"id\": \"$2\"}, {\"id\": \"$9\"}]}"}"""));

        AiReply reply = await gateway.AskAsync(VerifyRequest("Звезда") with { ReplayLinkIds = [501, 502] }, Ct);
        AiReply without = await gateway.AskAsync(VerifyRequest("Звезда"), Ct);

        Assert.Equal("""{"links":[{"id":502},{"id":"$9"}]}""", reply.Text);
        Assert.Contains("\"$2\"", without.Text, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_dollar_number_is_replaced_only_in_the_id_of_a_link_and_not_in_the_text_of_the_answer()
    {
        ReplayGateway gateway = Make(
            new ManualTimeProvider(),
            (
                "verify-a.json",
                """
                {"key": "*", "text": {
                  "fixes": [{"find": "цена", "replace": "цена \"$1\" рубль"}],
                  "links": [{"id": "$1", "action": "fix", "claim": "Связь стоит \"$2\" и ещё \"$1\".", "status": "theory"}],
                  "corrections": ["Было \"$1\""]
                }}
                """));

        AiReply reply = await gateway.AskAsync(VerifyRequest("Звезда") with { ReplayLinkIds = [501, 502] }, Ct);

        using var document = System.Text.Json.JsonDocument.Parse(reply.Text);
        System.Text.Json.JsonElement root = document.RootElement;
        Assert.Equal("цена \"$1\" рубль", root.GetProperty("fixes")[0].GetProperty("replace").GetString());
        System.Text.Json.JsonElement link = root.GetProperty("links")[0];
        Assert.Equal(501, link.GetProperty("id").GetInt32());
        Assert.Equal("Связь стоит \"$2\" и ещё \"$1\".", link.GetProperty("claim").GetString());
        Assert.Equal("Было \"$1\"", root.GetProperty("corrections")[0].GetString());
        Assert.Contains("цена", reply.Text, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_replay_file_parses()
    {
        string[] files = [.. Directory.EnumerateFiles(TestSettings.ReplayDir, "*.json")];

        Assert.NotEmpty(files);
        Assert.All(files, file => Assert.NotEmpty(Recorded.Read(file).Answers));
    }

    [Fact]
    public void Every_card_replay_file_holds_a_card_the_parser_accepts_except_the_two_that_are_broken_on_purpose()
    {
        string[] families = ["structure", "cause", "explanation", "history", "application", "kinship_dispute"];
        foreach (string file in Directory.EnumerateFiles(TestSettings.ReplayDir, "card-*.json").Where(f => !IsMore(f)))
        {
            var recorded = Recorded.Read(file);
            for (int i = 0; i < recorded.Answers.Count; i++)
            {
                bool broken = recorded.File == "card-broken.json" || (recorded.File == "card-retry.json" && i == 0);
                string text = recorded.Answers[i].Text;
                if (broken)
                {
                    Assert.Throws<AiBadAnswerException>(() => CardAnswerParser.Parse(text, families));
                }
                else
                {
                    int links = CardAnswerParser.Parse(text, families).Links.Count;
                    Assert.True(links >= 4, $"{recorded.File}, answer {i + 1}: {links} links, under four");
                }
            }
        }
    }

    [Fact]
    public void Every_more_replay_file_holds_an_answer_the_parser_accepts_except_the_one_that_is_broken_on_purpose()
    {
        string[] families = ["structure", "cause", "explanation", "history", "application", "kinship_dispute"];
        string[] files = [.. Directory.EnumerateFiles(TestSettings.ReplayDir, "card-more-*.json")];

        Assert.Equal(4, files.Length);
        foreach (string file in files)
        {
            var recorded = Recorded.Read(file);
            Assert.Equal("more", recorded.Version);
            Assert.All(recorded.Answers, answer =>
            {
                if (recorded.File == "card-more-broken.json")
                {
                    Assert.Throws<AiBadAnswerException>(() => MoreAnswerParser.Parse(answer.Text, families));
                }
                else
                {
                    Assert.NotEmpty(MoreAnswerParser.Parse(answer.Text, families).Paragraph);
                }
            });
        }
    }

    [Fact]
    public void The_long_recorded_paragraph_is_longer_than_the_recorded_card_so_that_it_is_cut()
    {
        string card = CardAnswerParser.Parse(ReplayText("card-any.json"), Families).Description;
        string paragraph = MoreAnswerParser.Parse(ReplayText("card-more-long.json"), Families).Paragraph;

        string? fitted = MoreParagraph.Fit(paragraph, CardText.ForDisplay(card).Length);

        Assert.True(CardText.ForDisplay(paragraph).Length > CardText.ForDisplay(card).Length);
        Assert.NotNull(fitted);
        Assert.True(CardText.ForDisplay(fitted).Length <= CardText.ForDisplay(card).Length);
        Assert.True(fitted.Length < paragraph.Length);
    }

    private static bool IsMore(string file) => Path.GetFileName(file).StartsWith("card-more-", StringComparison.Ordinal);

    [Fact]
    public void Every_verify_replay_file_holds_an_answer_the_parser_accepts()
    {
        int[] links = [1, 2, 3, 4, 5, 6];
        string[] files = [.. Directory.EnumerateFiles(TestSettings.ReplayDir, "verify-*.json")];

        Assert.NotEmpty(files);
        foreach (string file in files)
        {
            var recorded = Recorded.Read(file);
            Assert.All(recorded.Answers, answer => VerifyAnswerParser.Parse(Numbered(answer.Text), links));
        }
    }

    [Fact]
    public void The_recorded_check_of_the_card_fixes_it_and_the_broken_one_does_not_fit_its_text()
    {
        string card = CardAnswerParser.Parse(ReplayText("card-checked.json"), Families).Description;
        VerifyAnswer fixing = VerifyAnswerParser.Parse(Numbered(ReplayText("verify-fixes.json")), [1, 2, 3, 4]);
        VerifyAnswer broken = VerifyAnswerParser.Parse(ReplayText("verify-broken.json"), [1, 2, 3, 4]);

        string fixedText = VerifyFixes.Apply(card, fixing.Fixes);

        Assert.Contains("в 1752 году", fixedText, StringComparison.Ordinal);
        Assert.Equal(2, Assert.Single(fixing.Links).Id);
        Assert.NotEmpty(fixing.Corrections);
        Assert.Throws<BadVerifyAnswerException>(() => VerifyFixes.Apply(card, broken.Fixes));
    }

    [Fact]
    public void The_recorded_check_that_drops_everything_names_every_link_of_the_card_for_any_star()
    {
        int links = CardAnswerParser.Parse(ReplayText("card-any.json"), Families).Links.Count;
        VerifyAnswer dropping = VerifyAnswerParser.Parse(Numbered(ReplayText("verify-drop-all.json")), [.. Enumerable.Range(1, links)]);

        Assert.Equal(links, dropping.Links.Count);
        Assert.All(dropping.Links, change => Assert.Equal(VerifyAction.Drop, change.Action));
    }

    // What the gateway does to "$N" (the parser then reads the numbers of the links), without a gateway: the N-th link is the number N.
    private static string Numbered(string text) => Regex.Replace(text, "\"\\$(\\d+)\"", "$1", RegexOptions.None, TimeSpan.FromSeconds(1));

    private static string ReplayText(string file) => Recorded.Read(Path.Combine(TestSettings.ReplayDir, file)).Answers[0].Text;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static AiRequest CardRequest(string key, string? variant) =>
        new("card", CardPrompt.Version, "system", "prompt", key, variant);

    private static AiRequest VerifyRequest(string key) => new("verify", "product-verify-1", "system", "prompt", key);

    // The gateway on a folder of its own with the files the test writes, and the clock the test moves.
    private ReplayGateway Make(TimeProvider clock, params (string Name, string Content)[] files)
    {
        string folder = Path.Combine(Path.GetTempPath(), "atlas-replay-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        _folders.Add(folder);
        foreach ((string name, string content) in files)
        {
            File.WriteAllText(Path.Combine(folder, name), content);
        }

        var options = new AtlasOptions { Ai = new AiOptions { Mode = AiMode.Replay, ReplayDir = folder } };
        return new ReplayGateway(Options.Create(options), new FakeHostEnvironment(folder), clock, NullLogger<ReplayGateway>.Instance);
    }

    // The gateway has made the timers of its wait (the limit and the delay) before the test moves the clock.
    private static async Task WaitForTimersAsync(ManualTimeProvider clock, int count)
    {
        for (int i = 0; i < 500 && clock.CreatedTimers < count; i++)
        {
            await Task.Delay(10, Ct);
        }

        Assert.True(clock.CreatedTimers >= count, "the gateway did not start its wait");
    }

    [Fact]
    public void Tests_never_reach_the_real_ai() => Assert.IsType<ReplayGateway>(Gateway);

    [Fact]
    public async Task The_answer_recorded_for_the_question_is_chosen()
    {
        AiReply reply = await Gateway.AskAsync(
            RoutePrompt.For("Вопрос, на который ИИ отвечает не по форме"), TestContext.Current.CancellationToken);

        Assert.Equal(ProblemCode.AiBadAnswer, Assert.Throws<AiBadAnswerException>(() => RouteAnswerParser.Parse(reply.Text)).Code);
    }

    [Fact]
    public async Task Any_other_question_gets_the_default_answer()
    {
        AiReply reply = await Gateway.AskAsync(RoutePrompt.For("Отчего бывают приливы?"), TestContext.Current.CancellationToken);

        Assert.Equal("replay", reply.Model);
        Assert.Equal("Прилив и отлив", RouteAnswerParser.Parse(reply.Text).Route[0].Name);
    }
}
