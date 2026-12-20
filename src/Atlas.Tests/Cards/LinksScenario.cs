using System.Text.Json;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Features;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Npgsql;

namespace Atlas.Tests.Cards;

/// <summary>
/// What the scenarios of the proposed links share (spec B004): the request, the answers of the AI of the test, and the stars and the
/// targets the test makes itself — a star "outside the register" (no article) and targets of every origin.
/// </summary>
public abstract class LinksScenario(TestDatabase database, GatedFactory factory) : CardScenario(database, factory)
{
    /// <summary>The links of the proposal for the first star; the names are all known except the new one.</summary>
    protected const string FirstKnown = "Электромагнитное излучение";

    /// <summary>POST /api/knowledge/{id}/links.</summary>
    protected Task<HttpResponseMessage> ProposeAsync(int id, string query = "") =>
        Client.PostAsync($"/api/knowledge/{id}/links{query}", null, Ct);

    /// <summary>The answer of the AI for the links: the list of (to, family, kind, claim).</summary>
    protected static string LinksAnswer(params (string To, string Family, string Kind, string Claim)[] links)
    {
        var chosen = links.Select(l => new { to = l.To, family = l.Family, kind = l.Kind, claim = l.Claim, status = "established" });
        return JsonSerializer.Serialize(new { links = chosen });
    }

    /// <summary>The answer of the AI for any request for links of the test.</summary>
    protected void AnswerLinksWith(string text) => Hooks.Answer = request => request.Purpose == "links" ? text : null;

    /// <summary>A good answer: three known articles and one more link, to the given name.</summary>
    protected static string GoodLinks(string fourth)
    {
        return LinksAnswer(
            (FirstKnown, "structure", "является видом", "Свет — электромагнитное излучение."),
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов."),
            ("Оптика", "application", "изучается в", "Свет изучает оптика."),
            (fourth, "kinship_dispute", "родственно", "Выдуманная связь для проверки."));
    }

    /// <summary>A star outside the register: a knowledge the AI made, with its name and no article, so no candidates and no card.</summary>
    protected Task<int> StarAsync() => KnowledgeAsync("Звезда вне реестра", "ai");

    /// <summary>A knowledge of the given origin with a name of its own (the reconciliation finds it by it).</summary>
    protected async Task<int> KnowledgeAsync(string prefix, string origin)
    {
        string title = $"{prefix} {Guid.NewGuid():N}";
        return await ScalarAsync<int>(
            $"""
            WITH k AS (INSERT INTO atlas.knowledge (title, origin) VALUES ($1, '{origin}') RETURNING id),
            n AS (INSERT INTO atlas.name (knowledge_id, name, norm, source) SELECT id, $1, atlas.norm($1), '{origin}' FROM k)
            SELECT id FROM k
            """,
            title);
    }

    /// <summary>A live link from a call that is not a call for links: what a probe leaves on a star without a description.</summary>
    protected async Task<int> TraceAsync(int star)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        int target = await LinkSeed.KnowledgeAsync(connection, "ai", Ct);
        return (await LinkSeed.LinksAsync(connection, star, "card", [target], Ct)).Single();
    }

    /// <summary>The title of a knowledge.</summary>
    protected Task<string> TitleAsync(int id) => ScalarAsync<string>("SELECT title FROM atlas.knowledge WHERE id = $1", id);

    /// <summary>The live links of a star made by a call for links.</summary>
    protected Task<long> LiveLinksAsync(int star)
    {
        return CountAsync(
            "link l JOIN atlas.generation g ON g.id = l.generation_id",
            $"l.from_id = {star} AND l.retired_at IS NULL AND g.purpose = 'links'");
    }

    // A late commit the test never let go is rolled back before the rows are cleaned, and every request ends first (as the scenarios of
    // the numbers of submission do).
    protected override async Task BeforeCleanupAsync()
    {
        Hooks.Retire();
        await Hooks.AbandonLateCommitAsync();
        await Hooks.DrainAsync();
    }

    /// <summary>The knowledge read as <c>GET</c> gives it.</summary>
    protected async Task<KnowledgeView> ReadKnowledgeAsync(int id) => await ReadAsync<KnowledgeView>(await GetAsync(id));
}
