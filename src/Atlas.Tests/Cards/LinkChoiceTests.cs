using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;

namespace Atlas.Tests.Cards;

/// <summary>The selection of the links shared by the card and "propose links" (plan B004, "LinkChoice").</summary>
public sealed class LinkChoiceTests
{
    private const int Star = 7;

    private static readonly LinkFamilyInfo[] Families = [new(1, "context", "Контекст"), new(2, "part", "Часть")];

    private static CardAnswerLink Answer(string to, string family = "context") =>
        new(to, family, "вид", "утверждение", null, false);

    private static Resolution Known(int id) => new("said", "said", ReconciliationOutcome.Found, id);

    private static Resolution New(string norm) => new("said", "said", ReconciliationOutcome.Created, null, norm);

    private static List<CardLinkRow> Take(CardAnswerLink[] links, Resolution[] targets, int max, List<string>? dropped = null) =>
        LinkChoice.Take(Star, Families, links, targets, max, (dropped ?? []).Add);

    [Fact]
    public void The_star_itself_is_dropped_and_told()
    {
        var dropped = new List<string>();

        List<CardLinkRow> chosen = Take([Answer("Сама"), Answer("Другая")], [Known(Star), Known(1)], 5, dropped);

        Assert.Equal(1, Assert.Single(chosen).Target.KnowledgeId);
        Assert.Equal("link to Сама: the target is the star itself", Assert.Single(dropped));
    }

    [Fact]
    public void A_repeated_target_keeps_the_first_and_new_names_repeat_by_their_normal_form()
    {
        var dropped = new List<string>();
        CardAnswerLink[] links = [Answer("А"), Answer("А2"), Answer("Н"), Answer("Н2")];

        List<CardLinkRow> chosen = Take(links, [Known(1), Known(1), New("новое"), New("новое")], 5, dropped);

        Assert.Equal(["А", "Н"], chosen.Select(c => c.Answer.To));
        Assert.Equal(["link to А2: the target repeats", "link to Н2: the target repeats"], dropped);
    }

    [Fact]
    public void Six_links_with_a_limit_of_five_keep_the_first_five()
    {
        var dropped = new List<string>();
        CardAnswerLink[] links = [.. Enumerable.Range(1, 6).Select(i => Answer("Цель " + i))];

        List<CardLinkRow> chosen = Take(links, [.. Enumerable.Range(1, 6).Select(Known)], 5, dropped);

        Assert.Equal(5, chosen.Count);
        Assert.Equal("link to Цель 6: more than 5 links", Assert.Single(dropped));
    }

    [Fact]
    public void The_family_is_found_by_its_code_without_regard_to_case()
    {
        List<CardLinkRow> chosen = Take([Answer("Часть", "PART")], [Known(1)], 5);

        Assert.Equal(2, Assert.Single(chosen).FamilyId);
    }

    [Fact]
    public void No_link_left_is_ai_bad_answer()
    {
        AiBadAnswerException error = Assert.Throws<AiBadAnswerException>(() => Take([Answer("Сама")], [Known(Star)], 5));

        Assert.Equal(MessageKey.AiCardNoLinks.With().Key, error.Detail.Key);
    }
}
