using System.Net;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// "Check the card again" (spec B003, UC-4; criteria 8, 9) on the service as it runs, with its background part: the address puts the card
/// in the queue and the background service checks it. Each test waits for the end of its check before the rows are taken back.
/// </summary>
public sealed class RequestVerificationTests(TestDatabase database, CardWorkerFactory factory)
    : CardScenario(database, factory), IClassFixture<CardWorkerFactory>
{
    private const string Probe = "проба 007, смешанный способ";

    [Fact]
    public async Task Failed_then_retried()
    {
        int light = await IdOfAsync(Star);
        bool retried = false;
        Hooks.Answer = request => request.Purpose switch
        {
            "card" => GoodCard(),
            "verify" => retried ? VerifyAnswerJson([], []) : "Это не JSON.",
            _ => null,
        };
        await WriteCardAsync(light);
        KnowledgeView failed = await UntilCheckAsync(light, CardCheck.Failed);
        Assert.Equal(Verification.AiCreated, failed.Card!.Verification);
        Assert.Equal(1, Hooks.CallsOf("verify"));
        retried = true;

        HttpResponseMessage response = await RequestAsync(light);

        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        Assert.Equal("", await response.Content.ReadAsStringAsync(Ct));
        KnowledgeView done = await UntilCheckAsync(light, CardCheck.Done);
        Assert.Equal(Verification.AiVerified, done.Card!.Verification);
        Assert.Equal(2, Hooks.CallsOf("verify"));
        Assert.Equal(2, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {light}"));
    }

    [Fact]
    public async Task A_request_while_the_card_is_checked_is_202_and_the_AI_is_asked_once()
    {
        int light = await IdOfAsync(Star);
        var held = new Gate();
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        Hooks.AiBefore = (request, ct) => request.Purpose == "verify" ? held.PassAsync(ct) : Task.CompletedTask;
        await WriteCardAsync(light);
        await held.ReachedAsync();

        HttpResponseMessage first = await RequestAsync(light);
        HttpResponseMessage again = await RequestAsync(light);
        held.Open();

        Assert.Equal(HttpStatusCode.Accepted, first.StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, again.StatusCode);
        await UntilCheckAsync(light, CardCheck.Done);
        Assert.Equal(1, Hooks.CallsOf("verify"));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {light}"));
    }

    [Fact]
    public async Task A_card_that_is_checked_answers_200_and_nothing_is_asked()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        await WriteCardAsync(light);
        await UntilCheckAsync(light, CardCheck.Done);
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await RequestAsync(light);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(1, Hooks.CallsOf("verify"));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_card_the_probe_wrote_is_checked_when_asked()
    {
        int light = await IdOfAsync(Star);
        await WriteCardOfTheProbeAsync(light);
        Hooks.Answer = request => request.Purpose == "verify" ? VerifyAnswerJson([], []) : null;

        HttpResponseMessage response = await RequestAsync(light);

        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        KnowledgeView done = await UntilCheckAsync(light, CardCheck.Done);
        Assert.Equal(Verification.AiVerified, done.Card!.Verification);
        Assert.Equal(1, Hooks.CallsOf("verify"));
    }

    [Fact]
    public async Task A_dry_request_is_409_verification_off_and_nothing_is_added()
    {
        int light = await IdOfAsync(Star);
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await RequestAsync(light, "?dry=true");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("verification-off", await ProblemTypeAsync(response));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_knowledge_without_a_card_is_404_card_missing()
    {
        int atom = await IdOfAsync("Атом");

        HttpResponseMessage response = await RequestAsync(atom);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("card-missing", await ProblemTypeAsync(response));
    }

    [Fact]
    public async Task An_unknown_number_is_404_not_found()
    {
        HttpResponseMessage response = await RequestAsync(int.MaxValue);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("not-found", await ProblemTypeAsync(response));
    }

    private Task<HttpResponseMessage> RequestAsync(int id, string query = "") =>
        Client.PostAsync($"/api/knowledge/{id}/card/verification{query}", null, Ct);

    // A card of the probe, as the test copy has them: written by a service that has no room for checks (nothing is queued, nobody is
    // asked), then the call that wrote it is named as the probe's.
    private async Task WriteCardOfTheProbeAsync(int knowledgeId)
    {
        using var writer = new CardOffFactory();
        writer.Hooks.Reset();
        writer.Hooks.Answer = request => request.Purpose == "card" ? GoodCard() : null;
        using HttpClient client = writer.CreateClient();
        Assert.True((await client.PostAsync($"/api/knowledge/{knowledgeId}/card", null, Ct)).IsSuccessStatusCode);
        string generation = $"SELECT generation_id FROM atlas.description WHERE knowledge_id = {knowledgeId} AND is_current";
        await ScalarAsync<int>($"UPDATE atlas.generation SET prompt_version = '{Probe}' WHERE id = ({generation}) RETURNING id");
    }
}
