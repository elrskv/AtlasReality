using Atlas.Application.Features.Stars;

namespace Atlas.Tests.Domain;

/// <summary>The card text as it is read: links of the stored text become their words (BUG-008).</summary>
public sealed class CardTextTests
{
    [Theory]
    [InlineData("Связана с [[Термодинамика|термодинамикой]].", "Связана с термодинамикой.")]
    [InlineData("См. [[Оптика]].", "См. Оптика.")]
    [InlineData("[[Больцман, Людвиг|Больцман]] и [[Шеннон, Клод|Шеннон]]", "Больцман и Шеннон")]
    [InlineData("Пустая подпись: [[Свет|]].", "Пустая подпись: Свет.")]
    [InlineData("Пробельная подпись: [[Свет| ]].", "Пробельная подпись: Свет.")]
    [InlineData("Без ссылок.", "Без ссылок.")]
    [InlineData("Незакрытая [[Оптика и скобки [x]", "Незакрытая [[Оптика и скобки [x]")]
    public void A_link_becomes_its_label_or_its_target(string stored, string shown)
        => Assert.Equal(shown, CardText.ForDisplay(stored));

    [Fact]
    public void Read_gives_the_words_and_the_span_of_every_mention()
    {
        CardWords words = CardText.Read("Связана с [[Термодинамика|термодинамикой]] и [[Оптика]].");

        Assert.Equal("Связана с термодинамикой и Оптика.", words.Text);
        Assert.Equal(
            [new MentionSpan("Термодинамика", 10, 14), new MentionSpan("Оптика", 27, 6)],
            words.Mentions);
        Assert.Equal("термодинамикой", words.Text.Substring(10, 14));
        Assert.Equal("Оптика", words.Text.Substring(27, 6));
    }

    [Fact]
    public void A_character_outside_the_basic_plane_counts_as_two_units_before_a_mention()
    {
        // U+1F31F is a surrogate pair: JavaScript counts two units, so the span after it starts two later than the character count
        CardWords words = CardText.Read("\U0001F31F [[Звезда|звезда]]");

        Assert.Equal("\U0001F31F звезда", words.Text);
        MentionSpan span = Assert.Single(words.Mentions);
        Assert.Equal(3, span.Start);
        Assert.Equal("звезда", words.Text.Substring(span.Start, span.Length));
    }

    [Fact]
    public void A_blank_label_gives_the_target_and_text_without_links_has_no_mentions()
    {
        CardWords blank = CardText.Read("Это [[Свет| ]].");

        Assert.Equal("Это Свет.", blank.Text);
        Assert.Equal(new MentionSpan("Свет", 4, 4), Assert.Single(blank.Mentions));
        Assert.Empty(CardText.Read("Без ссылок.").Mentions);
    }

    [Fact]
    public void A_link_written_twice_gives_two_spans()
    {
        CardWords words = CardText.Read("[[Свет|свет]], потом снова [[Свет]]");

        Assert.Equal(["Свет", "Свет"], words.Mentions.Select(m => m.Target));
        Assert.Equal([0, 18], words.Mentions.Select(m => m.Start));
    }

    [Theory]
    [InlineData("Без скобок.")]
    [InlineData("")]
    [InlineData("[[Оптика]] и [[Свет|свет]].")]
    [InlineData("Номер [1] в одной скобке.")]
    public void Balanced_text_passes(string text) => Assert.True(CardText.IsBalanced(text));

    [Theory]
    [InlineData("Незакрытая [[Оптика.")]
    [InlineData("Незакрытая [[Оптика]")]
    [InlineData("Лишняя закрывающая ]] скобка.")]
    [InlineData("Вложенная [[Оптика и [[Свет]] вместе]].")]
    [InlineData("Тройная [[[Оптика]].")]
    [InlineData("Тройная закрывающая [[Оптика]]].")]
    [InlineData("Пустая цель [[]] и [[|слово]].")]
    [InlineData("Скобка в подписи [[Оптика|сл[ово]].")]
    public void Unbalanced_text_fails(string text) => Assert.False(CardText.IsBalanced(text));
}
