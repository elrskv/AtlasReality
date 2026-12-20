using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Infrastructure.Ai;
using Atlas.Infrastructure.Settings;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Ai;

/// <summary>
/// The recorded answers for the proposed links (plan B004, "Recorded answers", T31): each file is read, chosen by its own key from the
/// real folder, and parsed; the first answer of <c>links-broken-then-ok</c> is not in the form and the second is.
/// </summary>
public sealed class LinksReplayFilesTests
{
    private static readonly string[] Families = ["structure", "cause", "explanation", "history", "application", "kinship_dispute"];

    private static readonly (string File, string Key, int Links)[] Rows =
    [
        ("links-any.json", "*", 3),
        ("links-slow.json", "Эффект стеклянного маятника", 4),
        ("links-slow-2.json", "Парадокс двух библиотекарей", 4),
        ("links-slow-3.json", "Закон убывающего эха", 4),
        ("links-slow-4.json", "Гипотеза соляного компаса", 4),
        ("links-slow-5.json", "Принцип седьмого моста", 4),
    ];

    public static TheoryData<string, string, int> Files => [.. Rows];

    [Fact]
    public void Every_links_file_of_the_folder_is_in_this_test()
    {
        string[] names = [.. Directory.EnumerateFiles(TestSettings.ReplayDir, "links-*.json").Select(Path.GetFileName).OfType<string>()];
        string[] known = [.. Rows.Select(r => r.File), "links-broken-then-ok.json"];

        Assert.Equal(known.Order(StringComparer.Ordinal), names.Order(StringComparer.Ordinal));
    }

    [Theory]
    [MemberData(nameof(Files))]
    public async Task A_links_file_is_chosen_by_its_key_and_parses(string file, string key, int links)
    {
        var clock = new ManualTimeProvider();
        string asked = key == "*" ? "Знание, которого нет в файлах" : key;
        int delayMs = Recorded.Read(Path.Combine(TestSettings.ReplayDir, file)).Answers[0].DelayMs;

        Task<AiReply> reply = Gateway(clock).AskAsync(Request(asked), Ct);
        if (delayMs > 0)
        {
            // The gateway makes its two timers (the limit and the delay) before the clock is moved.
            await WaitForTimersAsync(clock, 2);
            clock.Advance(TimeSpan.FromMilliseconds(delayMs));
        }

        AiReply answer = await reply.WaitAsync(TimeSpan.FromSeconds(30), Ct);
        Assert.Equal(Served(file), answer.Raw);
        Assert.Equal(links, LinksAnswerParser.Parse(answer.Text, Families, _ => { }).Links.Count);
    }

    [Fact]
    public async Task The_broken_then_good_file_answers_out_of_form_first_and_well_second()
    {
        ReplayGateway gateway = Gateway(new ManualTimeProvider());
        AiRequest request = Request("Теорема о забытом зонтике");

        AiReply first = await gateway.AskAsync(request, Ct);
        AiReply second = await gateway.AskAsync(request, Ct);

        Assert.All([first.Raw, second.Raw], raw => Assert.Equal(Served("links-broken-then-ok.json"), raw));
        Assert.Throws<AiBadAnswerException>(() => LinksAnswerParser.Parse(first.Text, Families, _ => { }));
        Assert.Equal(4, LinksAnswerParser.Parse(second.Text, Families, _ => { }).Links.Count);
    }

    private static AiRequest Request(string key) => new(LinksPrompt.Purpose, LinksPrompt.Version, "system", "prompt", key);

    // What the gateway stores as the raw answer: the name of the file it answered from, so equal answers of two files differ.
    private static string Served(string file) => System.Text.Json.JsonSerializer.Serialize(new { replay = file });

    // The gateway on the real folder of recorded answers, with the clock the test moves.
    private static ReplayGateway Gateway(TimeProvider clock)
    {
        var options = new AtlasOptions { Ai = new AiOptions { Mode = AiMode.Replay, ReplayDir = TestSettings.ReplayDir } };
        return new ReplayGateway(
            Options.Create(options), new FakeHostEnvironment(TestSettings.ReplayDir), clock, NullLogger<ReplayGateway>.Instance);
    }

    private static async Task WaitForTimersAsync(ManualTimeProvider clock, int count)
    {
        for (int i = 0; i < 500 && clock.CreatedTimers < count; i++)
        {
            await Task.Delay(10, Ct);
        }

        Assert.True(clock.CreatedTimers >= count, "the gateway did not start its wait");
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
