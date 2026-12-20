using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Atlas.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Atlas.Tests.Cards;

/// <summary>The rows a card writes, on the test copy inside a transaction that is rolled back (plan B003, "CardRows").</summary>
public sealed class CardRowsTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    private const string NewName = "Новое знание для строк карточки";

    [Fact]
    public async Task The_rows_of_a_card_are_added_with_origin_kinds_claims_and_reconciliation_and_leave_nothing_after_a_rollback()
    {
        int star = await IdOfAsync("Свет");
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        (int kindId, short family, string label) = await ExistingKindAsync();
        int[] inArticle = await ArticleTargetsAsync(star, 2);
        int outside = await OutsideTheArticleAsync(star);
        AttachedCard card;
        long kindsBefore;
        await using (AsyncServiceScope scope = Factory.Services.CreateAsyncScope())
        {
            IAtlasDb db = scope.ServiceProvider.GetRequiredService<IAtlasDb>();
            await using IWriteTransaction transaction = await scope.ServiceProvider.GetRequiredService<IWriteTransactions>().BeginAsync(Ct);
            kindsBefore = await db.LinkKinds.LongCountAsync(Ct);
            CardLinkRow[] links =
            [
                Link(0, family, label.ToUpperInvariant(), Resolution(inArticle[0], "Статья один"), fromList: true),
                Link(1, family, "Новый вид теста", Resolution(inArticle[1], "Статья два"), fromList: false),
                Link(2, family, "новый  ВИД теста", Resolution(outside, "Вне статьи"), fromList: false),
                Link(3, family, "Другой новый вид", NewResolution(), fromList: false),
            ];
            ICardRows rows = scope.ServiceProvider.GetRequiredService<ICardRows>();
            LinkKindMap kinds = await rows.LockKindsAsync(transaction, links, Ct);
            card = await rows.AttachAsync(Input(star, links, Resolution(inArticle[0], "Статья один"), NewResolution()), kinds, Ct);
            await db.SaveChangesAsync(Ct);

            Assert.Equal(GenerationPurpose.Card, card.Generation.Purpose);
            Assert.True(card.Generation.Id > 0);
            Assert.Equal(star, card.Generation.KnowledgeId);
            Assert.Equal("""{"description":"x"}""", card.Generation.RawOutput);
            Assert.True(card.Description.IsCurrent);
            Assert.Equal(Verification.AiCreated, card.Description.Verification);
            Assert.Equal(card.Generation.Id, card.Description.GenerationId);
            Assert.Equal(
                [LinkOrigin.Article, LinkOrigin.Both, LinkOrigin.Ai, LinkOrigin.Ai],
                card.Links.Select(l => l.Link.Origin));
            Assert.All(card.Links, l => Assert.Equal(star, l.Link.FromId));
            Assert.All(card.Links, l => Assert.Equal(card.Generation.Id, l.Link.GenerationId));
            Assert.Equal(
                [ReconciliationContext.Link, ReconciliationContext.Link, ReconciliationContext.Link, ReconciliationContext.Link],
                card.Links.Select(l => l.Reconciliation.Context));
            Assert.Equal(["Статья один", "Статья два", "Вне статьи", NewName], card.Links.Select(l => l.Reconciliation.Said));
            Assert.Equal(["claim 0", "claim 1", "claim 2", "claim 3"], card.Links.Select(l => l.Claim.Body));
            Assert.All(card.Links, l => Assert.Equal(l.Link.Id, l.Claim.LinkId));
            Assert.All(card.Links, l => Assert.Equal(Verification.AiCreated, l.Claim.Verification));
            Assert.Equal(EpistemicStatus.Theory, card.Links[0].Claim.EpistemicStatus);

            // A wording in another case takes the kind that is there; a new wording, whatever its case and spaces, is made once.
            Assert.Equal(kindId, card.Links[0].Link.KindId);
            Assert.Equal(card.Links[1].Link.KindId, card.Links[2].Link.KindId);
            Assert.NotEqual(kindId, card.Links[1].Link.KindId);
            Assert.NotEqual(card.Links[1].Link.KindId, card.Links[3].Link.KindId);
            Assert.Equal(kindsBefore + 2, await db.LinkKinds.LongCountAsync(Ct));
            int made = card.Links[1].Link.KindId;
            Assert.Equal("Новый вид теста", await db.LinkKinds.Where(k => k.Id == made).Select(k => k.Label).SingleAsync(Ct));

            // The new name is one knowledge, shared by the link and the mention; it is outside the registry.
            Knowledge created = Assert.Single(card.Created);
            Assert.Equal(NewName, created.Title);
            Assert.Equal(KnowledgeOrigin.Ai, created.Origin);
            Assert.Equal(created.Id, card.Links[3].Link.ToId);
            Assert.Equal(2, card.Mentions.Count);
            Assert.All(card.Mentions, m => Assert.Equal(ReconciliationContext.Description, m.Context));
            Assert.Equal(created.Id, card.Mentions.Single(m => m.Said == NewName).KnowledgeId);
            Assert.Equal(inArticle[0], card.Mentions.Single(m => m.Said == "Статья один").KnowledgeId);
            Assert.Equal(1, await db.Names.LongCountAsync(n => n.Norm == "новое знание для строк карточки", Ct));
        }

        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_card_with_no_links_takes_no_locks_and_makes_no_kind()
    {
        await using AsyncServiceScope scope = Factory.Services.CreateAsyncScope();
        await using IWriteTransaction transaction = await scope.ServiceProvider.GetRequiredService<IWriteTransactions>().BeginAsync(Ct);

        LinkKindMap kinds = await scope.ServiceProvider.GetRequiredService<ICardRows>().LockKindsAsync(transaction, [], Ct);

        Assert.Null(kinds.Find(1, "что угодно"));
    }

    [Fact]
    public async Task A_mention_that_stands_twice_is_one_row()
    {
        int star = await IdOfAsync("Свет");
        int target = (await ArticleTargetsAsync(star, 1))[0];
        await using AsyncServiceScope scope = Factory.Services.CreateAsyncScope();
        IAtlasDb db = scope.ServiceProvider.GetRequiredService<IAtlasDb>();
        await using IWriteTransaction transaction = await scope.ServiceProvider.GetRequiredService<IWriteTransactions>().BeginAsync(Ct);
        ICardRows rows = scope.ServiceProvider.GetRequiredService<ICardRows>();
        CardRowsInput input = Input(star, [], Resolution(target, "Дважды"), Resolution(target, "Дважды"));

        AttachedCard card = await rows.AttachAsync(input, new LinkKindMap([]), Ct);
        await db.SaveChangesAsync(Ct);

        Assert.Single(card.Mentions);
        Assert.Empty(card.Links);
    }

    private static CardRowsInput Input(int star, CardLinkRow[] links, params Resolution[] mentions)
    {
        return new CardRowsInput(
            star,
            CardPrompt.Version,
            new AiReply("test", "text", 7, "{}"),
            """{"description":"x"}""",
            "Текст [[Статья один]] и [[" + NewName + "]].",
            links,
            mentions);
    }

    private static CardLinkRow Link(int n, short family, string kind, Resolution target, bool fromList)
    {
        var answer = new CardAnswerLink(target.Said, "family", kind, "claim " + n, EpistemicStatus.Theory, fromList);
        return new CardLinkRow(answer, family, target);
    }

    private static Resolution Resolution(int knowledgeId, string said) => new(said, said, ReconciliationOutcome.Found, knowledgeId);

    private static Resolution NewResolution() =>
        new(NewName, NewName, ReconciliationOutcome.Created, null, "новое знание для строк карточки");

    private async Task<(int Id, short Family, string Label)> ExistingKindAsync()
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand(
            "SELECT id, family_id, label FROM atlas.link_kind WHERE label <> upper(label) ORDER BY id LIMIT 1", connection);
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync(Ct);
        Assert.True(await reader.ReadAsync(Ct), "the test copy has no link kind");
        return (reader.GetInt32(0), reader.GetInt16(1), reader.GetString(2));
    }

    private async Task<int[]> ArticleTargetsAsync(int star, int count)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand($"""
            SELECT c.to_id FROM draft.candidate c JOIN atlas.knowledge k ON k.id = c.to_id
            WHERE c.from_id = {star} AND c.to_id <> {star} ORDER BY c.to_id LIMIT {count}
            """, connection);
        var ids = new List<int>();
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync(Ct);
        while (await reader.ReadAsync(Ct))
        {
            ids.Add(reader.GetInt32(0));
        }

        Assert.Equal(count, ids.Count);
        return [.. ids];
    }

    private async Task<int> OutsideTheArticleAsync(int star)
    {
        return await ScalarAsync<int>($"""
            SELECT k.id FROM atlas.knowledge k
            WHERE k.id <> {star} AND NOT EXISTS (SELECT 1 FROM draft.candidate c WHERE c.from_id = {star} AND c.to_id = k.id)
            ORDER BY k.id LIMIT 1
            """);
    }
}
