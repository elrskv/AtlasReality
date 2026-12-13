using System.Text.Json;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Cards;

/// <summary>What the scenarios of the card share: the requests, the answers of the AI of the test and the star they are about.</summary>
public abstract class CardScenario(TestDatabase database, GatedFactory factory) : ScenarioTest(database, factory)
{
    /// <summary>A star of the test copy with an article, many candidates and no card.</summary>
    protected const string Star = "Свет";

    protected GateHooks Hooks { get; } = Cleared(factory);

    /// <summary>POST /api/knowledge/{id}/card.</summary>
    protected Task<HttpResponseMessage> WriteCardAsync(int id, string query = "") =>
        Client.PostAsync($"/api/knowledge/{id}/card{query}", null, Ct);

    /// <summary>The number of rows of a table of the test copy that fit the condition.</summary>
    protected Task<long> CountAsync(string table, string where) => ScalarAsync<long>($"SELECT count(*) FROM atlas.{table} WHERE {where}");

    /// <summary>GET /api/knowledge/{id}.</summary>
    protected Task<HttpResponseMessage> GetAsync(int id) => Client.GetAsync($"/api/knowledge/{id}", Ct);

    /// <summary>The answer of the AI for a card: the description and the links (to, family, kind, claim).</summary>
    protected static string CardAnswer(string description, params (string To, string Family, string Kind, string Claim)[] links)
    {
        var chosen = links.Select(
            l => new { to = l.To, family = l.Family, kind = l.Kind, claim = l.Claim, status = "established", source = "list" });
        return JsonSerializer.Serialize(new { description, links = chosen });
    }

    /// <summary>The answer of the AI for "more": the paragraph and the new links (to, family, kind, claim).</summary>
    protected static string MoreAnswerJson(string paragraph, params (string To, string Family, string Kind, string Claim)[] links)
    {
        var chosen = links.Select(
            l => new { to = l.To, family = l.Family, kind = l.Kind, claim = l.Claim, status = "established", source = "list" });
        return JsonSerializer.Serialize(new { paragraph, links = chosen });
    }

    /// <summary>The answer of the AI for a card and for "more", each by the scenario of the request.</summary>
    protected void AnswerCardAndMore(string card, string more) =>
        Hooks.Answer = request => request.Purpose == "card" ? (request.ReplayVariant == "more" ? more : card) : null;

    /// <summary>The text of <see cref="GoodCard"/> as the AI wrote it, with its marks.</summary>
    protected const string GoodDescription =
        "Свет — это [[Электромагнитное излучение|излучение]], которое видит глаз; его частицы — [[Фотон|фотоны]]. Изучает свет [[Оптика]].";

    /// <summary>A good answer for the star: two names in the text, four links to known articles.</summary>
    protected static string GoodCard()
    {
        return CardAnswer(
            GoodDescription,
            ("Электромагнитное излучение", "structure", "является видом", "Свет — электромагнитное излучение."),
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов."),
            ("Скорость света", "explanation", "имеет предел", "Скорость света в вакууме постоянна."),
            ("Оптика", "application", "изучается в", "Свет изучает оптика."));
    }

    /// <summary>The answer of the AI for any card request of the test.</summary>
    protected void AnswerCardWith(string text) =>
        Hooks.Answer = request => request.Purpose == "card" ? text : null;

    /// <summary>The answer of the AI for a check: the edits of the text, the changes of the links, the corrections.</summary>
    protected static string VerifyAnswerJson(
        (string Find, string Replace)[] fixes, object[] links, params string[] corrections)
    {
        return JsonSerializer.Serialize(new
        {
            fixes = fixes.Select(f => new { find = f.Find, replace = f.Replace }),
            links,
            corrections,
        });
    }

    /// <summary>The AI writes the given card and checks it with what <paramref name="verify"/> makes of the numbers of its links.</summary>
    protected void AnswerCardAndVerify(string card, Func<IReadOnlyList<int>, string> verify)
    {
        Hooks.Answer = request => request.Purpose switch
        {
            "card" => card,
            "verify" => verify(request.ReplayLinkIds!),
            _ => null,
        };
    }

    /// <summary>Reads the knowledge until its card has this state of the check (the background service works meanwhile).</summary>
    protected async Task<KnowledgeView> UntilCheckAsync(int knowledgeId, CardCheck check)
    {
        KnowledgeView view = await ReadAsync<KnowledgeView>(await GetAsync(knowledgeId));
        for (int attempt = 0; attempt < 200 && view.Card?.Check != check; attempt++)
        {
            await Task.Delay(50, Ct);
            view = await ReadAsync<KnowledgeView>(await GetAsync(knowledgeId));
        }

        Assert.Equal(check, view.Card?.Check);
        return view;
    }

    /// <summary>The current version of the description of the knowledge.</summary>
    protected Task<int> CurrentVersionAsync(int knowledgeId) =>
        ScalarAsync<int>($"SELECT id FROM atlas.description WHERE knowledge_id = {knowledgeId} AND is_current");

    /// <summary>
    /// The check of the card as the background service runs it, sent through a scope of the service for the current version (the
    /// service of a factory without the worker, so that nobody else checks the card).
    /// </summary>
    protected async Task VerifyAsync(int knowledgeId)
    {
        int version = await CurrentVersionAsync(knowledgeId);
        await using AsyncServiceScope scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ISender>()
            .Send(new Atlas.Application.Features.Cards.VerifyCard.Command(knowledgeId, version), Ct);
    }

    /// <summary>
    /// A card of the probe, as the test copy has them: written by a service that has no room for checks (nothing is queued, nobody is
    /// asked), then the call that wrote it is named as the probe's. The service of the test does not know the card.
    /// </summary>
    protected async Task WriteCardOfTheProbeAsync(int knowledgeId)
    {
        using var writer = new CardOffFactory();
        writer.Hooks.Reset();
        writer.Hooks.Answer = request => request.Purpose == "card" ? GoodCard() : null;
        using HttpClient client = writer.CreateClient();
        Assert.True((await client.PostAsync($"/api/knowledge/{knowledgeId}/card", null, Ct)).IsSuccessStatusCode);
        string generation = $"SELECT generation_id FROM atlas.description WHERE knowledge_id = {knowledgeId} AND is_current";
        await ScalarAsync<int>(
            $"UPDATE atlas.generation SET prompt_version = 'проба 007, смешанный способ' WHERE id = ({generation}) RETURNING id");
    }

    private static GateHooks Cleared(GatedFactory factory)
    {
        factory.Hooks.Reset();
        return factory.Hooks;
    }
}
