using System.Net;
using System.Text.Json;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Features;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// "More" (spec B003, UC-5; criterion 12): one more paragraph and up to two more ways for a card, through the service with the AI of
/// the test. The service has room for checks and no background part, so a card that is written stays <c>pending</c>.
/// </summary>
public sealed class MoreTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private const string Paragraph = "Ещё свет несёт [[Энергия|энергию]], и это объясняет, почему [[Земля]] живёт под солнцем.";

    [Fact]
    public async Task Extends_card()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndMore(SixLinks(), MoreAnswerJson(
            Paragraph,
            ("Энергия", "structure", "несёт", "Свет переносит энергию."),
            ("Земля", "application", "освещает", "Свет освещает Землю."),
            ("Гравитация", "explanation", "искривляется", "Гравитация искривляет путь света.")));
        WrittenKnowledgeView first = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));
        Assert.Equal(6, first.Card!.Links.Count);
        Assert.False(first.Card.Extended);

        WrittenKnowledgeView more = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(light));

        WrittenCardView card = more.Card!;
        Assert.True(card.Extended);
        Assert.Equal(CardCheck.Pending, card.Check);
        Assert.Equal(Verification.AiCreated, card.Verification);
        Assert.Equal(2, card.Description.Split("\n\n").Length);
        Assert.StartsWith(first.Card.Description, card.Description, StringComparison.Ordinal);
        Assert.EndsWith("Ещё свет несёт энергию, и это объясняет, почему Земля живёт под солнцем.", card.Description);
        Assert.Equal(8, card.Links.Count);
        Assert.All(first.Card.Links, old => Assert.Contains(card.Links, now => now.To == old.To));
        Assert.Equal(2, card.Links.Count(now => first.Card.Links.All(old => old.To != now.To)));
        Assert.Equal(card.Links, more.Ways);
        Assert.Equal(2, Hooks.CallsOf("card"));
        Assert.Equal(2, await CountAsync("description", $"knowledge_id = {light}"));
        Assert.Equal(1, await CountAsync("description", $"knowledge_id = {light} AND is_current"));
        Assert.Equal(1, await CountAsync("generation", $"knowledge_id = {light} AND prompt_version = 'product-card-more-1'"));
        Assert.Equal(8, await CountAsync("link", $"from_id = {light} AND retired_at IS NULL"));
    }

    [Fact]
    public async Task A_second_more_gives_the_card_as_it_is_and_the_AI_is_not_asked()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndMore(GoodCard(), MoreAnswerJson("Ещё одно о свете.", ("Масса", "explanation", "связана с", "Свет и масса.")));
        await WriteCardAsync(light);
        WrittenKnowledgeView once = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(light));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        WrittenKnowledgeView again = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(light));

        Assert.Equal(JsonSerializer.Serialize(once, Json), JsonSerializer.Serialize(again, Json));
        Assert.True(again.Card!.Extended);
        Assert.Equal(2, Hooks.CallsOf("card"));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_paragraph_longer_than_the_card_is_cut_at_the_end_of_the_last_sentence_that_fits()
    {
        int light = await IdOfAsync(Star);
        string longer = "Первое. " + string.Join(' ', Enumerable.Repeat("Это длинное предложение продолжает рассказ о свете.", 6));
        AnswerCardAndMore(GoodCard(), MoreAnswerJson(longer));
        WrittenKnowledgeView first = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));

        WrittenKnowledgeView more = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(light));

        string[] parts = more.Card!.Description.Split("\n\n");
        Assert.Equal(2, parts.Length);
        Assert.True(parts[1].Length <= first.Card!.Description.Length);
        Assert.True(parts[1].Length < longer.Length);
        Assert.EndsWith(".", parts[1], StringComparison.Ordinal);
        Assert.StartsWith("Первое. ", parts[1], StringComparison.Ordinal);
        Assert.Equal(4, more.Card.Links.Count);
    }

    [Fact]
    public async Task A_paragraph_whose_first_sentence_is_longer_than_the_card_is_a_bad_answer_and_nothing_changes()
    {
        int light = await IdOfAsync(Star);
        string hugeSentence = string.Join(' ', Enumerable.Repeat("очень длинное", 40)) + ".";
        AnswerCardAndMore(GoodCard(), MoreAnswerJson(hugeSentence));
        await WriteCardAsync(light);
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await MoreAsync(light);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadGateway, "ai-bad-answer", "ИИ ответил не по форме", "Продолжение длиннее самой карточки.");
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task An_answer_that_is_not_the_form_is_a_bad_answer_and_the_card_stays_as_it_was()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndMore(GoodCard(), "Конечно! Вот продолжение.");
        WrittenKnowledgeView first = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await MoreAsync(light);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("ai-bad-answer", await ProblemTypeAsync(response));
        Assert.Equal(before, await AtlasRowsAsync());
        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(light));
        Assert.False(read.Card!.Extended);
        Assert.False(read.CardWriting);
        Assert.Equal(first.Card!.Description, read.Card.Description);
    }

    [Fact]
    public async Task A_knowledge_without_a_card_is_404_card_missing()
    {
        int atom = await IdOfAsync("Атом");

        HttpResponseMessage response = await MoreAsync(atom);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("card-missing", await ProblemTypeAsync(response));
        Assert.Equal(0, Hooks.CallsOf("card"));
    }

    [Fact]
    public async Task Two_at_once_ask_the_AI_once_the_second_is_409_and_a_repeat_after_gives_the_card_without_the_AI()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndMore(GoodCard(), MoreAnswerJson("Ещё о свете.", ("Масса", "explanation", "связана с", "Свет и масса.")));
        await WriteCardAsync(light);
        var held = new Gate();
        Hooks.AiBefore = (request, ct) => request.ReplayVariant == "more" ? held.PassAsync(ct) : Task.CompletedTask;

        Task<HttpResponseMessage> writing = MoreAsync(light);
        await held.ReachedAsync();
        HttpResponseMessage second = await MoreAsync(light);
        KnowledgeView during = await ReadAsync<KnowledgeView>(await GetAsync(light));
        held.Open();
        WrittenKnowledgeView done = await ReadAsync<WrittenKnowledgeView>(await writing);
        WrittenKnowledgeView repeat = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(light));

        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        Assert.Equal("card-in-progress", await ProblemTypeAsync(second));
        Assert.True(during.CardWriting);
        Assert.NotNull(during.Card);
        Assert.False(during.Card.Extended);
        Assert.True(done.Card!.Extended);
        Assert.Equal(JsonSerializer.Serialize(done, Json), JsonSerializer.Serialize(repeat, Json));
        Assert.Equal(2, Hooks.CallsOf("card"));
    }

    [Fact]
    public async Task A_client_that_leaves_finds_the_card_being_written_and_then_extended()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndMore(GoodCard(), MoreAnswerJson("Ещё о свете.", ("Масса", "explanation", "связана с", "Свет и масса.")));
        await WriteCardAsync(light);
        var held = new Gate();
        Hooks.AiBefore = (request, ct) => request.ReplayVariant == "more" ? held.PassAsync(ct) : Task.CompletedTask;
        using var leave = CancellationTokenSource.CreateLinkedTokenSource(Ct);

        Task<HttpResponseMessage> first = Client.PostAsync($"/api/knowledge/{light}/card/more", null, leave.Token);
        await held.ReachedAsync();
        await leave.CancelAsync();
        KnowledgeView during = await ReadAsync<KnowledgeView>(await GetAsync(light));
        held.Open();
        await Task.WhenAny(first);
        KnowledgeView after = await UntilExtendedAsync(light);

        Assert.True(during.CardWriting);
        Assert.False(during.Card!.Extended);
        Assert.False(after.CardWriting);
        Assert.True(after.Card!.Extended);
    }

    [Fact]
    public async Task The_names_the_card_marked_before_keep_their_knowledge_and_the_new_paragraph_adds_its_own()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndMore(GoodCard(), MoreAnswerJson("Ещё о [[Фотон|фотоне]] и о [[Земля|Земле]]."));
        WrittenKnowledgeView first = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));
        Assert.Equal(3, first.Card!.Mentions.Count);

        WrittenKnowledgeView more = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(light));

        WrittenCardView card = more.Card!;
        Assert.All(first.Card.Mentions, old => Assert.Contains(card.Mentions, now => now == old));
        string[] words = [.. card.Mentions.Select(m => card.Description.Substring(m.Start, m.Length))];
        Assert.Equal(5, words.Length);
        Assert.Equal(["фотоне", "Земле"], words[3..]);
        Assert.Equal(card.Mentions[1].To, card.Mentions[3].To);
        Assert.Equal(
            4,
            await Reconciled(light, "description"));
    }

    [Fact]
    public async Task The_names_of_the_old_text_that_have_no_reconciliation_row_are_reconciled_anew()
    {
        int light = await IdOfAsync(Star);
        // A card of the probe, written here: the probe kept no rows for the names its text marks.
        await WriteCardOfTheProbeAsync(light);
        long removed = await ScalarAsync<long>($"""
            WITH gone AS (
                DELETE FROM atlas.reconciliation
                WHERE context = 'description'
                  AND generation_id = (SELECT generation_id FROM atlas.description WHERE knowledge_id = {light} AND is_current)
                RETURNING 1)
            SELECT count(*) FROM gone
            """);
        Assert.Equal(3, removed);
        AnswerCardAndMore(GoodCard(), MoreAnswerJson("Ещё одно о свете."));

        WrittenKnowledgeView more = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(light));

        Assert.Equal(3, await Reconciled(light, "description"));
        int?[] named = [await IdOfAsync("Электромагнитное излучение"), await IdOfAsync("Фотон"), await IdOfAsync("Оптика")];
        Assert.Equal(named, more.Card!.Mentions.Select(m => m.To));
    }

    [Fact]
    public async Task A_trial_run_answers_the_extended_card_and_stores_nothing()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndMore(GoodCard(), MoreAnswerJson("Ещё о свете.", ("Масса", "explanation", "связана с", "Свет и масса.")));
        WrittenKnowledgeView first = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        WrittenKnowledgeView trial = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(light, "?dry=true"));

        Assert.True(trial.Dry);
        Assert.True(trial.Card!.Extended);
        Assert.Equal(CardCheck.None, trial.Card.Check);
        Assert.Equal(2, trial.Card.Description.Split("\n\n").Length);
        Assert.Equal(before, await AtlasRowsAsync());
        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(light));
        Assert.False(read.Card!.Extended);
        Assert.Equal(first.Card!.Description, read.Card.Description);
    }

    private Task<HttpResponseMessage> MoreAsync(int id, string query = "") =>
        Client.PostAsync($"/api/knowledge/{id}/card/more{query}", null, Ct);

    private async Task<KnowledgeView> UntilExtendedAsync(int id)
    {
        KnowledgeView view = await ReadAsync<KnowledgeView>(await GetAsync(id));
        for (int attempt = 0; attempt < 100 && view.Card?.Extended != true; attempt++)
        {
            await Task.Delay(100, Ct);
            view = await ReadAsync<KnowledgeView>(await GetAsync(id));
        }

        return view;
    }

    // The reconciliation rows of the call that wrote the current description of the knowledge, in one context.
    private Task<long> Reconciled(int knowledgeId, string context)
    {
        return CountAsync(
            "reconciliation r JOIN atlas.description d ON d.generation_id = r.generation_id",
            $"d.knowledge_id = {knowledgeId} AND d.is_current AND r.context = '{context}'");
    }

    // Six ways to articles the test copy has.
    private static string SixLinks()
    {
        return CardAnswer(
            GoodDescription,
            ("Электромагнитное излучение", "structure", "является видом", "Свет — электромагнитное излучение."),
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов."),
            ("Скорость света", "explanation", "имеет предел", "Скорость света в вакууме постоянна."),
            ("Оптика", "application", "изучается в", "Свет изучает оптика."),
            ("Масса", "explanation", "не имеет", "У фотона нет массы покоя."),
            ("Время", "explanation", "замедляется", "Время зависит от скорости."));
    }
}
