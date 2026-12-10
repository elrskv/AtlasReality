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
}
