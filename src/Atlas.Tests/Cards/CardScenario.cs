using System.Text.Json;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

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

    /// <summary>A good answer for the star: two names in the text, four links to known articles.</summary>
    protected static string GoodCard()
    {
        return CardAnswer(
            "Свет — это [[Электромагнитное излучение|излучение]], которое видит глаз; " +
            "его частицы — [[Фотон|фотоны]]. Изучает свет [[Оптика]].",
            ("Электромагнитное излучение", "structure", "является видом", "Свет — электромагнитное излучение."),
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов."),
            ("Скорость света", "explanation", "имеет предел", "Скорость света в вакууме постоянна."),
            ("Оптика", "application", "изучается в", "Свет изучает оптика."));
    }

    /// <summary>The answer of the AI for any card request of the test.</summary>
    protected void AnswerCardWith(string text) =>
        Hooks.Answer = request => request.Purpose == "card" ? text : null;

    private static GateHooks Cleared(GatedFactory factory)
    {
        factory.Hooks.Reset();
        return factory.Hooks;
    }
}
