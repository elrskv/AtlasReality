using Atlas.Application.Common.Ai;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Ai;

namespace Atlas.Tests.Ai;

public sealed class LinksPromptTests
{
    private static readonly LinkFamilyInfo[] Families = [new(1, "context", "Контекст"), new(2, "part", "Часть")];

    [Fact]
    public void The_request_is_for_links_and_keyed_by_the_title()
    {
        var source = new CardSource(7, "Свет", "Свет — излучение.", [], Families, new HashSet<int>(), []);

        AiRequest request = LinksPrompt.For(source);

        Assert.Equal("links", request.Purpose);
        Assert.Equal("product-links-1", request.PromptVersion);
        Assert.Equal("Свет", request.ReplayKey);
        Assert.Null(request.ReplayVariant);
        Assert.Equal(CardPrompt.SystemText, request.System);
        Assert.Contains("Title: Свет", request.Prompt, StringComparison.Ordinal);
        Assert.Contains("Start of its article: Свет — излучение.", request.Prompt, StringComparison.Ordinal);
        Assert.Contains("context - Контекст", request.Prompt, StringComparison.Ordinal);
        Assert.Contains("part - Часть", request.Prompt, StringComparison.Ordinal);
        Assert.Contains("3 to 5 ways onward", request.Prompt, StringComparison.Ordinal);
    }

    [Fact]
    public void A_star_without_an_article_has_no_start_and_the_candidates_never_appear()
    {
        var source = new CardSource(7, "Свет", null, [new Candidate(1, "Оптика")], Families, new HashSet<int>(), []);

        AiRequest request = LinksPrompt.For(source);

        Assert.DoesNotContain("Start of its article", request.Prompt, StringComparison.Ordinal);
        Assert.DoesNotContain("Оптика", request.Prompt, StringComparison.Ordinal);
        Assert.DoesNotContain("Candidates", request.Prompt, StringComparison.Ordinal);
    }
}
