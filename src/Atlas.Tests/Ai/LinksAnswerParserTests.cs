using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Domain.Codes;

namespace Atlas.Tests.Ai;

public sealed class LinksAnswerParserTests
{
    private static readonly string[] Families = ["explanation", "context", "part"];

    private static string Link(string to = "Оптика", string family = "context", string kind = "раздел физики",
        string claim = "Свет изучает оптика.", string status = "established") =>
        $$"""{"to": "{{to}}", "family": "{{family}}", "kind": "{{kind}}", "claim": "{{claim}}", "status": "{{status}}"}""";

    private static LinksAnswer Parse(string text, List<string>? dropped = null) =>
        LinksAnswerParser.Parse(text, Families, (dropped ?? []).Add);

    [Fact]
    public void A_well_formed_answer_is_read_and_keeps_the_object()
    {
        string text = $$"""Вот: {"links": [{{Link()}}], "extra": 1} """.Trim();

        LinksAnswer answer = Parse(text);

        CardAnswerLink link = Assert.Single(answer.Links);
        var expected = new CardAnswerLink("Оптика", "context", "раздел физики", "Свет изучает оптика.", EpistemicStatus.Established, false);
        Assert.Equal(expected, link);
        Assert.Equal(text[5..], answer.Json);
    }

    [Fact]
    public void A_link_with_an_unknown_family_is_dropped_and_told()
    {
        var dropped = new List<string>();

        LinksAnswer answer = Parse($$"""{"links": [{{Link(family: "nonsense")}}, {{Link(to: "Фотон")}}]}""", dropped);

        Assert.Equal("Фотон", Assert.Single(answer.Links).To);
        Assert.Contains("unknown family", Assert.Single(dropped), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("   ", "утверждение")]
    [InlineData("вид", "   ")]
    public void A_link_with_an_empty_kind_or_claim_is_dropped(string kind, string claim)
    {
        var dropped = new List<string>();

        LinksAnswer answer = Parse($$"""{"links": [{{Link(kind: kind, claim: claim)}}]}""", dropped);

        Assert.Empty(answer.Links);
        Assert.Single(dropped);
    }

    [Fact]
    public void An_invalid_status_is_null_and_the_link_stays()
    {
        LinksAnswer answer = Parse($$"""{"links": [{{Link(status: "sure")}}]}""");

        Assert.Null(Assert.Single(answer.Links).Status);
    }

    [Fact]
    public void An_unsolicited_source_list_is_not_believed()
    {
        const string link = """{"to": "Оптика", "family": "context", "kind": "раздел", "claim": "Утверждение.", "source": "list"}""";

        LinksAnswer answer = Parse($$"""{"links": [{{link}}]}""");

        Assert.False(Assert.Single(answer.Links).FromList);
    }

    [Fact]
    public void No_usable_link_is_an_empty_list_not_an_error()
    {
        var dropped = new List<string>();

        LinksAnswer answer = Parse($$"""{"links": [{{Link(family: "nonsense")}}]}""", dropped);

        Assert.Empty(answer.Links);
        Assert.Single(dropped);
    }

    [Theory]
    [InlineData("Конечно! Вот связи.")]
    [InlineData("{\"links\": [}")]
    public void An_answer_without_an_object_or_not_json_is_ai_bad_answer(string text) =>
        Assert.Equal(ProblemCode.AiBadAnswer, Assert.Throws<AiBadAnswerException>(() => Parse(text)).Code);

    // PostgreSQL's jsonb refuses a NUL and a lone surrogate: such an answer is a bad answer (502), never a failed write (500).
    [Theory]
    [InlineData("{\"links\": [LINK], \"note\": \"a\\u0000b\"}")]
    [InlineData("{\"links\": [LINK], \"a\\u0000\": 1}")]
    [InlineData("{\"links\": [LINK], \"note\": 1e200000}")]
    [InlineData("{\"links\": [{\"to\": \"\\ud800\", \"family\": \"context\", \"kind\": \"вид\", \"claim\": \"Утверждение.\"}]}")]
    public void An_answer_the_database_cannot_store_is_ai_bad_answer(string text)
    {
        string answer = text.Replace("LINK", Link(), StringComparison.Ordinal);

        Assert.Equal(ProblemCode.AiBadAnswer, Assert.Throws<AiBadAnswerException>(() => Parse(answer)).Code);
    }
}
