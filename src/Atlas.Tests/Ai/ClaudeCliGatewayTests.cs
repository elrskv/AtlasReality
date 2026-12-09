using System.Net;
using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Infrastructure.Ai;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Ai;

/// <summary>Reading what the <c>claude</c> process printed, and the service when the AI fails.</summary>
public sealed class ClaudeCliGatewayTests(TestDatabase database, NoReplayFactory factory)
    : ScenarioTest(database, factory), IClassFixture<NoReplayFactory>
{
    [Fact]
    public void Output_that_is_not_json_is_unavailable_and_shows_nothing_of_it()
    {
        AiUnavailableException failure = Assert.Throws<AiUnavailableException>(
            () => ClaudeCliGateway.Parse("secret stderr noise", "sonnet", 5));

        Assert.DoesNotContain("secret", failure.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Json_that_is_not_an_object_is_unavailable() =>
        Assert.Throws<AiUnavailableException>(() => ClaudeCliGateway.Parse("[1]", "sonnet", 5));

    [Fact]
    public void An_error_envelope_is_unavailable_and_shows_nothing_of_it()
    {
        AiUnavailableException failure = Assert.Throws<AiUnavailableException>(() =>
            ClaudeCliGateway.Parse("""{"is_error":true,"result":"secret reason"}""", "sonnet", 5));

        Assert.DoesNotContain("secret", failure.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_good_envelope_gives_the_text_and_the_model_asked_for()
    {
        AiReply reply = ClaudeCliGateway.Parse(
            """{"is_error":false,"result":"hello","modelUsage":{"claude-haiku-x":{},"claude-sonnet-x":{}}}""", "sonnet", 7);

        Assert.Equal("hello", reply.Text);
        Assert.Equal("claude-sonnet-x", reply.Model);
        Assert.Equal(7, reply.DurationMs);
    }

    [Fact]
    public async Task A_failing_ai_leaves_the_suggested_question_not_asked()
    {
        (int question, int n, int suggestion) = await UnaskedSuggestionAsync();
        string before = await Client.GetStringAsync($"/api/questions/{question}", Ct);

        HttpResponseMessage response = await Client.PostAsync($"/api/questions/{question}/next/{n}?dry=true", null, Ct);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("ai-unavailable", await ProblemTypeAsync(response));
        Assert.Equal(before, await Client.GetStringAsync($"/api/questions/{question}", Ct));
        Assert.True(await ScalarAsync<bool>($"SELECT asked_at IS NULL FROM atlas.question WHERE id = {suggestion}"));
    }
}
