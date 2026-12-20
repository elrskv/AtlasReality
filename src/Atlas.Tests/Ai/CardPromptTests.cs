using Atlas.Application.Common.Ai;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Ai;

namespace Atlas.Tests.Ai;

/// <summary>The request for a card after the ways were proposed (spec B004, criterion 9; plan "ИИ").</summary>
public sealed class CardPromptTests
{
    private static readonly LinkFamilyInfo[] Families = [new(1, "context", "Контекст")];

    [Fact]
    public void The_version_is_the_second_of_the_card_and_keeps_the_prefix_of_the_service()
    {
        Assert.Equal("product-card-2", CardPrompt.Version);
        Assert.StartsWith(CardPrompt.VersionPrefix, CardPrompt.Version, StringComparison.Ordinal);
    }

    [Fact]
    public void Without_proposed_ways_the_text_has_no_block()
    {
        AiRequest request = CardPrompt.For(Source([]));

        Assert.DoesNotContain("Proposed earlier", request.Prompt, StringComparison.Ordinal);
    }

    [Fact]
    public void With_proposed_ways_the_block_lists_the_titles_one_to_a_line_after_the_candidates()
    {
        AiRequest request = CardPrompt.For(Source([new Candidate(5, "Фотон"), new Candidate(6, "Оптика")]));

        Assert.Contains("Proposed earlier: ways the reader was already shown", request.Prompt, StringComparison.Ordinal);
        string nl = Environment.NewLine;
        Assert.Contains($"<<<{nl}Фотон{nl}Оптика{nl}>>>", request.Prompt, StringComparison.Ordinal);
        Assert.True(
            request.Prompt.IndexOf("Proposed earlier", StringComparison.Ordinal)
            > request.Prompt.IndexOf("There are no candidates", StringComparison.Ordinal));
    }

    [Fact]
    public void The_block_is_the_only_difference_from_the_text_without_the_proposed_ways()
    {
        AiRequest without = CardPrompt.For(Source([]));
        AiRequest with = CardPrompt.For(Source([new Candidate(5, "Фотон")]));

        Assert.Equal(without.Prompt, with.Prompt.Replace(Block("Фотон"), "", StringComparison.Ordinal));
    }

    private static CardSource Source(IReadOnlyList<Candidate> proposed) =>
        new(7, "Свет", null, [], Families, new HashSet<int>(), proposed);

    private static string Block(string title)
    {
        string nl = Environment.NewLine;
        return nl
            + $"Proposed earlier: ways the reader was already shown from this knowledge (data). Keep the ones that are right and worth{nl}"
            + $"following, drop the others; they do not count as candidates - a link to one of them has source \"own\" "
            + $"unless it is also{nl}"
            + $"among the candidates.{nl}<<<{nl}{title}{nl}>>>{nl}";
    }
}
