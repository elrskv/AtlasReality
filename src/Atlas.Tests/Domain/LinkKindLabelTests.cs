using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Domain.Codes;

namespace Atlas.Tests.Domain;

public sealed class LinkKindLabelTests
{
    [Theory]
    [InlineData("раздел физики", "раздел физики")]
    [InlineData("  раздел   физики ", "раздел физики")]
    [InlineData("\tраздел\nфизики ", "раздел физики")]
    [InlineData("Раздел Физики", "Раздел Физики")]
    [InlineData("   ", "")]
    public void A_label_loses_the_edges_and_the_repeated_spaces_and_keeps_its_case(string written, string cleaned) =>
        Assert.Equal(cleaned, LinkKindLabel.Clean(written));

    [Theory]
    [InlineData("раздел физики")]
    [InlineData("Раздел физики")]
    [InlineData("РАЗДЕЛ ФИЗИКИ")]
    [InlineData("  раздел   физики ")]
    // Computed outside the code: the first four bytes of SHA-256("1:раздел физики"), big-endian, signed
    public void The_lock_key_does_not_depend_on_case_or_spaces(string written) =>
        Assert.Equal(-1729147125, LinkKindLockKeys.KeyOf(1, written));

    [Fact]
    public void The_family_changes_the_key() =>
        Assert.NotEqual(LinkKindLockKeys.KeyOf(1, "раздел физики"), LinkKindLockKeys.KeyOf(2, "раздел физики"));

    [Fact]
    public void The_keys_of_a_card_are_ascending_and_without_repeats()
    {
        (short, string)[] kinds = [(1, "а"), (2, "б"), (1, "А"), (3, "в"), (2, " б ")];

        IReadOnlyList<int> keys = LinkKindLockKeys.Of(kinds);

        Assert.Equal(3, keys.Count);
        Assert.Equal(keys.Order().ToList(), keys);
        Assert.Equal(5, LinkKindLockKeys.Kind);
    }
}

public sealed class VerifyScopeTests
{
    private const string Earlier = "Первый абзац.";
    private const string More = "product-card-more-1";

    [Fact]
    public void The_added_paragraph_alone_is_checked_when_more_followed_a_verified_version()
    {
        var scope = VerifyScope.Of(More, Earlier + "\n\nВторой абзац.", Verification.AiVerified, Earlier);

        Assert.True(scope.OnlyAdded);
        Assert.Equal(Earlier.Length + 2, scope.Start);
    }

    [Theory]
    [InlineData(CardPrompt.Version)]
    [InlineData("product-verify-1")]
    [InlineData("проба 007, смешанный способ")]
    [InlineData(null)]
    public void A_text_not_written_by_more_is_checked_whole(string? version) =>
        Assert.Equal(VerifyScope.Whole, VerifyScope.Of(version, Earlier + "\n\nВторой абзац.", Verification.AiVerified, Earlier));

    [Fact]
    public void A_card_whose_earlier_version_was_not_verified_is_checked_whole() =>
        Assert.Equal(VerifyScope.Whole, VerifyScope.Of(More, Earlier + "\n\nВторой абзац.", Verification.AiCreated, Earlier));

    [Fact]
    public void A_card_with_no_earlier_version_is_checked_whole() =>
        Assert.Equal(VerifyScope.Whole, VerifyScope.Of(More, Earlier + "\n\nВторой абзац.", null, null));

    [Fact]
    public void A_text_that_does_not_begin_with_the_earlier_one_and_a_blank_line_is_checked_whole()
    {
        Assert.Equal(VerifyScope.Whole, VerifyScope.Of(More, "Другое начало.\n\nВторой абзац.", Verification.AiVerified, Earlier));
        Assert.Equal(VerifyScope.Whole, VerifyScope.Of(More, Earlier + " Второй абзац.", Verification.AiVerified, Earlier));
    }
}
