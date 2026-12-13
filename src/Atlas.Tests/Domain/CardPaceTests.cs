using Atlas.Application.Features.Stars;

namespace Atlas.Tests.Domain;

public sealed class CardPaceTests
{
    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(4)]
    public void Fewer_than_five_calls_show_eight_seconds(int count) =>
        Assert.Equal(8, CardPace.MedianSeconds([.. Enumerable.Repeat(20_000, count)]));

    [Fact]
    public void Five_calls_show_their_median_in_seconds_with_one_decimal() =>
        Assert.Equal(7.4, CardPace.MedianSeconds([9_000, 7_400, 1_000, 12_000, 6_100]));

    // 7_450 and 9_000 are in the middle: 8.225 seconds, shown as 8.2
    [Fact]
    public void An_even_number_of_calls_shows_the_mean_of_the_middle_two_rounded_to_tenths() =>
        Assert.Equal(8.2, CardPace.MedianSeconds([1_000, 7_000, 7_450, 9_000, 9_500, 20_000]));

    [Fact]
    public void A_half_tenth_is_rounded_up() =>
        Assert.Equal(7.3, CardPace.MedianSeconds([7_250, 7_250, 7_250, 7_250, 7_250]));
}
