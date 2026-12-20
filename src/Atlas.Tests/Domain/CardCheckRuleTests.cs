using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;

namespace Atlas.Tests.Domain;

public sealed class CardCheckRuleTests
{
    private const int Version = 7;

    private static CardMarksSnapshot Marks(bool scanned, params (int Id, CardCheck State)[] checks) =>
        new(1, false, false, checks.ToDictionary(c => c.Id, c => c.State), scanned);

    private static CardCheck Rule(Verification step, CardMarksSnapshot marks, bool byService = true, bool writes = true) =>
        CardCheckRule.Of(step, Version, byService, marks, writes);

    [Fact]
    public void A_verified_description_is_done_whatever_the_marks_say()
    {
        CardMarksSnapshot marks = Marks(true, (Version, CardCheck.Failed));

        Assert.Equal(CardCheck.Done, Rule(Verification.AiVerified, marks, writes: false));
    }

    [Theory]
    [InlineData(CardCheck.Pending)]
    [InlineData(CardCheck.Deferred)]
    [InlineData(CardCheck.Failed)]
    public void The_state_kept_for_this_version_is_shown(CardCheck state) =>
        Assert.Equal(state, Rule(Verification.AiCreated, Marks(true, (Version, state))));

    [Fact]
    public void A_state_of_another_version_is_not_shown() =>
        Assert.Equal(CardCheck.Deferred, Rule(Verification.AiCreated, Marks(true, (Version - 1, CardCheck.Failed))));

    [Fact]
    public void An_instance_that_does_not_write_shows_none_without_a_state() =>
        Assert.Equal(CardCheck.None, Rule(Verification.AiCreated, Marks(true), writes: false));

    [Fact]
    public void A_card_of_the_probe_shows_none_without_a_state() =>
        Assert.Equal(CardCheck.None, Rule(Verification.AiCreated, Marks(true), byService: false));

    [Fact]
    public void A_card_of_the_service_is_pending_until_the_first_rescan_is_done() =>
        Assert.Equal(CardCheck.Pending, Rule(Verification.AiCreated, Marks(false)));

    [Fact]
    public void A_card_of_the_service_without_a_state_after_the_rescan_is_deferred() =>
        Assert.Equal(CardCheck.Deferred, Rule(Verification.AiCreated, Marks(true)));

    [Fact]
    public void The_state_of_an_accepted_request_for_a_probe_card_is_shown() =>
        Assert.Equal(CardCheck.Pending, Rule(Verification.AiCreated, Marks(true, (Version, CardCheck.Pending)), byService: false));
}
