using System.Globalization;
using System.Resources;
using Atlas.Api.Platform.Errors;
using Atlas.Api.Platform.Localization;
using Atlas.Application.Common.Errors;

namespace Atlas.Tests.Platform;

/// <summary>Criterion 10 of spec B003: the four new codes and the new bad-answer cases have status, type and Russian texts.</summary>
public sealed class CardProblemCodesTests
{
    private static readonly ResourceManager Resources = new(typeof(Messages));

    [Theory]
    [InlineData(ProblemCode.CardInProgress, 409, "card-in-progress", "Карточка ещё пишется", "Карточка этого знания ещё пишется.")]
    [InlineData(ProblemCode.LinksInProgress, 409, "links-in-progress", "Связи ещё ищутся", "Для этого знания ещё ищутся связи.")]
    [InlineData(ProblemCode.CardMissing, 404, "card-missing", "Не найдено", "У этого знания ещё нет карточки.")]
    [InlineData(ProblemCode.VerificationOff, 409, "verification-off", "Проверка выключена",
        "На этом экземпляре проверка карточек выключена.")]
    [InlineData(ProblemCode.VerificationCap, 409, "verification-cap", "Предел проверок",
        "Дневной предел проверок исчерпан, попросите завтра.")]
    public void A_card_code_has_its_status_its_type_and_its_russian_texts(
        ProblemCode code, int status, string type, string title, string detail)
    {
        ProblemInfo info = ProblemTable.Of(code);

        Assert.Equal(status, info.Status);
        Assert.Equal(type, info.Type);
        Assert.Equal(title, Resources.GetString(info.TitleKey.Name, CultureInfo.InvariantCulture));
        Assert.Equal(detail, Resources.GetString($"{type}.detail", CultureInfo.InvariantCulture));
    }

    [Fact]
    public void Every_exception_carries_its_code_and_the_key_of_its_detail()
    {
        AtlasException[] exceptions =
        [
            new CardInProgressException(),
            new LinksInProgressException(),
            new CardMissingException(),
            new VerificationOffException(),
            new VerificationCapException(),
        ];

        Assert.Equal(
            [
                ProblemCode.CardInProgress, ProblemCode.LinksInProgress, ProblemCode.CardMissing, ProblemCode.VerificationOff,
                ProblemCode.VerificationCap,
            ],
            exceptions.Select(e => e.Code));
        Assert.Equal(
            [
                "card-in-progress.detail", "links-in-progress.detail", "card-missing.detail", "verification-off.detail",
                "verification-cap.detail",
            ],
            exceptions.Select(e => e.Detail.Key));
    }

    [Theory]
    [InlineData("ai-bad-answer.detail.card-no-description", "ИИ не написал описание.")]
    [InlineData("ai-bad-answer.detail.card-brackets", "В описании не закрыты скобки упоминаний.")]
    [InlineData("ai-bad-answer.detail.card-no-links", "В ответе ИИ нет ни одной годной связи.")]
    [InlineData("ai-bad-answer.detail.more-no-paragraph", "ИИ не написал продолжение.")]
    [InlineData("ai-bad-answer.detail.more-too-long", "Продолжение длиннее самой карточки.")]
    public void A_new_case_of_a_bad_answer_has_its_russian_detail(string key, string detail) =>
        Assert.Equal(detail, Resources.GetString(key, CultureInfo.InvariantCulture));
}
