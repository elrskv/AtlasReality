using System.Collections.Concurrent;
using Atlas.Application.Common.Ai;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// What the check looks at after "more" and how the two meet (spec B003, criteria 8 and 12; findings 5 and 10) on the service as it
/// runs, with its background part. Every test waits for the end of its checks before the rows are taken back.
/// </summary>
public sealed class VerifyScopeScenarioTests(TestDatabase database, CardWorkerFactory factory)
    : CardScenario(database, factory), IClassFixture<CardWorkerFactory>
{
    private const string NewParagraph = "Ещё свет несёт энергию.";
    private const string Context = "CONTEXT, ALREADY CHECKED";
    private const string CheckThis = "CHECK THIS";

    [Fact]
    public async Task The_check_after_more_on_a_checked_card_looks_at_the_new_paragraph_and_the_new_link_and_counts_by_the_compass()
    {
        int light = await IdOfAsync(Star);
        var prompts = new ConcurrentQueue<string>();
        Hooks.Answer = request => request.Purpose switch
        {
            "card" => request.ReplayVariant == "more" ? NewWay() : OldCard(),
            "verify" => FixesTheFirstLink(request, prompts),
            _ => null,
        };
        await WriteCardAsync(light);
        await UntilCheckAsync(light, CardCheck.Done);

        Assert.True((await MoreAsync(light)).IsSuccessStatusCode);
        KnowledgeView after = await UntilCheckAsync(light, CardCheck.Done);

        string[] asked = [.. prompts];
        Assert.Equal(2, asked.Length);
        Assert.DoesNotContain(CheckThis, asked[0], StringComparison.Ordinal);
        string second = asked[1];
        int context = second.IndexOf(Context, StringComparison.Ordinal);
        int checkThis = second.IndexOf(CheckThis, StringComparison.Ordinal);
        Assert.InRange(context, 0, checkThis - 1);
        Assert.InRange(second.IndexOf("Скорость света |", StringComparison.Ordinal), context, checkThis);
        Assert.True(second.IndexOf(NewParagraph, StringComparison.Ordinal) > checkThis);
        Assert.True(second.IndexOf("Энергия |", StringComparison.Ordinal) > checkThis);
        // The new way stands last in the text of the request and first by the compass: the number the answer gave is the compass's
        CardView card = after.Card!;
        Assert.Equal(Verification.AiVerified, card.Verification);
        Assert.Equal("Свет несёт энергию в виде фотонов.", card.Links.Single(l => l.Name == "Энергия").Claim);
        Assert.Equal("Скорость света в вакууме постоянна.", card.Links.Single(l => l.Name == "Скорость света").Claim);
        Assert.Equal(["Уточнена связь с энергией."], card.Corrections);
    }

    [Fact]
    public async Task After_a_failed_check_more_is_checked_whole_and_the_card_is_verified_only_after_that()
    {
        int light = await IdOfAsync(Star);
        var prompts = new ConcurrentQueue<string>();
        Hooks.Answer = request => request.Purpose switch
        {
            "card" => request.ReplayVariant == "more" ? NewWay() : OldCard(),
            "verify" => FailsThenPasses(request, prompts),
            _ => null,
        };
        await WriteCardAsync(light);
        KnowledgeView failed = await UntilCheckAsync(light, CardCheck.Failed);
        Assert.Equal(Verification.AiCreated, failed.Card!.Verification);

        Assert.True((await MoreAsync(light)).IsSuccessStatusCode);
        KnowledgeView after = await UntilCheckAsync(light, CardCheck.Done);

        string[] asked = [.. prompts];
        Assert.Equal(2, asked.Length);
        Assert.DoesNotContain(CheckThis, asked[1], StringComparison.Ordinal);
        Assert.DoesNotContain(Context, asked[1], StringComparison.Ordinal);
        Assert.Contains(NewParagraph, asked[1], StringComparison.Ordinal);
        Assert.Contains("Скорость света |", asked[1], StringComparison.Ordinal);
        Assert.Equal(Verification.AiVerified, after.Card!.Verification);
        Assert.True(after.Card.Extended);
    }

    [Fact]
    public async Task More_during_a_check_drops_the_result_of_that_check_and_the_new_version_is_checked_next()
    {
        int light = await IdOfAsync(Star);
        var held = new Gate();
        int verifies = 0;
        Hooks.Answer = request => request.Purpose switch
        {
            "card" => request.ReplayVariant == "more" ? NewWay() : OldCard(),
            "verify" => verifies == 1
                ? VerifyAnswerJson([("которое видит глаз", "которое воспринимает глаз")], [], "Исправлено: глаз воспринимает свет.")
                : VerifyAnswerJson([], []),
            _ => null,
        };
        Hooks.AiBefore = (request, ct) => request.Purpose == "verify" && Interlocked.Increment(ref verifies) == 1
            ? held.PassAsync(ct)
            : Task.CompletedTask;
        await WriteCardAsync(light);
        await held.ReachedAsync();

        Assert.True((await MoreAsync(light)).IsSuccessStatusCode);
        held.Open();
        KnowledgeView after = await UntilCheckAsync(light, CardCheck.Done);

        CardView card = after.Card!;
        Assert.Equal(Verification.AiVerified, card.Verification);
        Assert.True(card.Extended);
        Assert.DoesNotContain("воспринимает", card.Description, StringComparison.Ordinal);
        Assert.Empty(card.Corrections);
        Assert.Equal(2, Hooks.CallsOf("verify"));
    }

    [Fact]
    public async Task A_failure_of_the_check_that_more_overtook_does_not_change_the_state_of_the_new_version()
    {
        int light = await IdOfAsync(Star);
        var held = new Gate();
        int verifies = 0;
        Hooks.Answer = request => request.Purpose switch
        {
            "card" => request.ReplayVariant == "more" ? NewWay() : OldCard(),
            "verify" => verifies == 1 ? "Это не JSON." : VerifyAnswerJson([], []),
            _ => null,
        };
        Hooks.AiBefore = (request, ct) => request.Purpose == "verify" && Interlocked.Increment(ref verifies) == 1
            ? held.PassAsync(ct)
            : Task.CompletedTask;
        await WriteCardAsync(light);
        await held.ReachedAsync();

        Assert.True((await MoreAsync(light)).IsSuccessStatusCode);
        held.Open();
        KnowledgeView after = await UntilCheckAsync(light, CardCheck.Done);

        Assert.Equal(Verification.AiVerified, after.Card!.Verification);
        Assert.True(after.Card.Extended);
        Assert.Equal(2, Hooks.CallsOf("verify"));
    }

    [Fact]
    public async Task A_change_of_a_link_that_was_checked_before_is_a_bad_answer_for_the_check_after_more()
    {
        int light = await IdOfAsync(Star);
        Hooks.Answer = request => request.Purpose switch
        {
            "card" => request.ReplayVariant == "more" ? NewWay() : OldCard(),
            "verify" => request.Prompt.Contains(CheckThis, StringComparison.Ordinal)
                ? DropsALinkOfTheContext(request)
                : VerifyAnswerJson([], []),
            _ => null,
        };
        await WriteCardAsync(light);
        KnowledgeView checkedCard = await UntilCheckAsync(light, CardCheck.Done);
        int linksBefore = checkedCard.Card!.Links.Count;
        long retiredBefore = await CountAsync("link", $"from_id = {light} AND retired_at IS NOT NULL");

        Assert.True((await MoreAsync(light)).IsSuccessStatusCode);
        KnowledgeView after = await UntilCheckAsync(light, CardCheck.Failed);

        Assert.Equal(2, Hooks.CallsOf("verify"));
        Assert.Equal(linksBefore + 1, after.Card!.Links.Count);
        Assert.Equal(retiredBefore, await CountAsync("link", $"from_id = {light} AND retired_at IS NOT NULL"));
    }

    private Task<HttpResponseMessage> MoreAsync(int id) => Client.PostAsync($"/api/knowledge/{id}/card/more", null, Ct);

    // The old ways are of the families explanation and application: the new one, of structure, comes first by the compass.
    private static string OldCard()
    {
        return CardAnswer(
            GoodDescription,
            ("Скорость света", "explanation", "имеет предел", "Скорость света в вакууме постоянна."),
            ("Оптика", "application", "изучается в", "Свет изучает оптика."),
            ("Масса", "explanation", "не имеет", "У фотона нет массы покоя."),
            ("Время", "explanation", "замедляется", "Время зависит от скорости."));
    }

    private static string NewWay() =>
        MoreAnswerJson(NewParagraph, ("Энергия", "structure", "несёт", "Свет переносит энергию."));

    // The first check confirms the card as it is; the second one corrects the way that stands first by the compass.
    private static string FixesTheFirstLink(AiRequest request, ConcurrentQueue<string> prompts)
    {
        prompts.Enqueue(request.Prompt);
        if (prompts.Count == 1)
        {
            return VerifyAnswerJson([], []);
        }

        int first = request.ReplayLinkIds![0];
        object[] links = [new { id = first, action = "fix", claim = "Свет несёт энергию в виде фотонов.", status = "theory" }];
        return VerifyAnswerJson([], links, "Уточнена связь с энергией.");
    }

    // The first link by the compass is the new one, under CHECK THIS; the second is an old one, in the context: it may not be touched.
    private static string DropsALinkOfTheContext(AiRequest request) =>
        VerifyAnswerJson([], [new { id = request.ReplayLinkIds![1], action = "drop" }]);

    private static string FailsThenPasses(AiRequest request, ConcurrentQueue<string> prompts)
    {
        prompts.Enqueue(request.Prompt);
        return prompts.Count == 1 ? "Это не JSON." : VerifyAnswerJson([], []);
    }
}
