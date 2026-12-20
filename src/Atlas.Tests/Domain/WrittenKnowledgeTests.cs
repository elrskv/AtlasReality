using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;

namespace Atlas.Tests.Domain;

public sealed class WrittenKnowledgeTests
{
    private static readonly IReadOnlySet<int> None = new HashSet<int>();

    private static KnowledgeView View(CardCheck check = CardCheck.Pending, bool cardWriting = true, bool linksWriting = false)
    {
        Way known = new(10, "Оптика", KnowledgeKind.Concept, "context", "раздел", "Свет изучает оптика.", EpistemicStatus.Theory, true);
        Way made = new(901, "Новое", null, "explanation", "почему", "Утверждение.", null, false);
        Mention[] mentions = [new Mention(0, 4, 10), new Mention(7, 5, 901)];
        CardView card = new("Свет и Новое.", Verification.AiCreated, [known, made], check, true, ["Правка."], mentions);
        return new KnowledgeView(
            1, "Свет", KnowledgeOrigin.Wikipedia, null, ["physics"], 5, [], null, [known, made], 3, card, cardWriting, 8.5, linksWriting);
    }

    [Fact]
    public void A_real_write_keeps_every_number_and_the_state_and_says_the_write_is_over()
    {
        WrittenKnowledgeView written = WrittenKnowledge.From(View(), dry: false, None);

        Assert.False(written.Dry);
        Assert.False(written.CardWriting);
        Assert.Equal(8.5, written.CardWritingP50Seconds);
        Assert.Equal([10, 901], written.Ways.Select(w => w.To));
        Assert.Equal(CardCheck.Pending, written.Card!.Check);
        Assert.Equal([10, 901], written.Card.Links.Select(w => w.To));
        Assert.Equal([10, 901], written.Card.Mentions.Select(m => m.To));
        Assert.Equal("Свет изучает оптика.", written.Ways[0].Claim);
        Assert.Equal(EpistemicStatus.Theory, written.Card.Links[0].Status);
    }

    [Fact]
    public void The_answer_of_a_write_keeps_confirmed_of_every_way_and_never_says_links_are_being_proposed()
    {
        WrittenKnowledgeView written = WrittenKnowledge.From(View(linksWriting: true), dry: false, None);

        Assert.False(written.LinksWriting);
        Assert.Equal([true, false], written.Ways.Select(w => w.Confirmed));
        Assert.Equal([true, false], written.Card!.Links.Select(w => w.Confirmed));
    }

    [Fact]
    public void A_dry_run_hides_the_numbers_of_what_the_rolled_back_transaction_made()
    {
        WrittenKnowledgeView written = WrittenKnowledge.From(View(), dry: true, new HashSet<int> { 901 });

        Assert.True(written.Dry);
        Assert.Equal([10, (int?)null], written.Ways.Select(w => w.To));
        Assert.Equal([10, (int?)null], written.Card!.Links.Select(w => w.To));
        Assert.Equal([10, (int?)null], written.Card.Mentions.Select(m => m.To));
        Assert.Equal(new WrittenMention(7, 5, null), written.Card.Mentions[1]);
    }

    [Fact]
    public void A_dry_run_has_no_state_of_the_second_pass() =>
        Assert.Equal(CardCheck.None, WrittenKnowledge.From(View(CardCheck.Deferred), dry: true, None).Card!.Check);

    [Fact]
    public void A_knowledge_without_a_card_has_none()
    {
        KnowledgeView bare = View() with { Card = null };

        Assert.Null(WrittenKnowledge.From(bare, dry: false, None).Card);
    }
}
