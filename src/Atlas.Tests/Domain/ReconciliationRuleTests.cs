using Atlas.Service.Domain.Codes;
using Atlas.Service.Domain.Reconciling;

namespace Atlas.Service.Tests.Domain;

public sealed class ReconciliationRuleTests
{
    [Theory]
    [InlineData("Закон_всемирного_тяготения", "Закон всемирного тяготения")]
    [InlineData("  Свет \t и   тень ", "Свет и тень")]
    public void A_name_is_cleaned(string said, string clean) => Assert.Equal(clean, ReconciliationRule.Clean(said));

    [Fact]
    public void Nothing_found_is_created() =>
        Assert.Equal(ReconciliationOutcome.Created, ReconciliationRule.Look([]).Outcome);

    [Fact]
    public void One_knowledge_with_the_title_is_found_even_beside_others()
    {
        var look = ReconciliationRule.Look([Match(1, isTitle: true), Match(2), Match(3, recordKind: 1)]);

        Assert.Equal((ReconciliationOutcome.Found, 1), (look.Outcome!.Value, look.KnowledgeId!.Value));
    }

    [Fact]
    public void The_only_knowledge_under_another_name_is_a_synonym()
    {
        var look = ReconciliationRule.Look([Match(7)]);

        Assert.Equal((ReconciliationOutcome.Synonym, 7), (look.Outcome!.Value, look.KnowledgeId!.Value));
    }

    [Fact]
    public void Lists_count_only_when_no_article_is_about_the_thing()
    {
        Assert.Equal(5, ReconciliationRule.Look([Match(5), Match(6, recordKind: 2)]).KnowledgeId);
        Assert.Equal(6, ReconciliationRule.Look([Match(6, recordKind: 2), Match(8, recordKind: 1)]).KnowledgeId);
    }

    [Fact]
    public void A_wikidata_alias_alone_or_several_options_are_left_for_later()
    {
        Assert.False(ReconciliationRule.Look([Match(4, aliasOnly: true)]).IsSettled);
        Assert.False(ReconciliationRule.Look([Match(4), Match(5)]).IsSettled);
        Assert.True(ReconciliationRule.Look([Match(4, recordKind: 1)]).Disambiguation);
    }

    [Fact]
    public void An_alias_stays_only_when_a_neighbour_links_to_it()
    {
        NameMatch[] options = [Match(1, aliasOnly: true), Match(2, aliasOnly: true), Match(3)];

        Assert.Equal([2, 3], ReconciliationRule.KeepBacked(options, new HashSet<int> { 2 })!.Select(o => o.KnowledgeId));
        Assert.Null(ReconciliationRule.KeepBacked([Match(1, aliasOnly: true)], new HashSet<int>()));
    }

    [Fact]
    public void The_choice_is_by_links_then_by_article_length() =>
        Assert.Equal(3, ReconciliationRule.Choose([new(1, 0, 90_000), new(2, 2, 100), new(3, 2, 5_000)]));

    private static NameMatch Match(int id, short recordKind = 0, bool isTitle = false, bool aliasOnly = false) =>
        new(id, recordKind, isTitle, aliasOnly, 1_000);
}
