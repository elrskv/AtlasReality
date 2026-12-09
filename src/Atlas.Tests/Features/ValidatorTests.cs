using FluentValidation.Results;
using Ask = Atlas.Application.Features.Questions.AskQuestion;
using AskNext = Atlas.Application.Features.Questions.AskNextQuestion;

namespace Atlas.Tests.Features;

/// <summary>The rules of the commands (TD-09): no database, no host, the validators alone.</summary>
public sealed class ValidatorTests
{
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(" \t\r\n ")]
    [InlineData("\u0001​")]
    public void A_question_empty_after_cleaning_is_refused(string text)
    {
        ValidationResult result = new Ask.Validator().Validate(new Ask.Command(text));

        Assert.False(result.IsValid);
        Assert.Equal("Вопрос пуст.", result.Errors[0].ErrorMessage);
    }

    [Fact]
    public void A_missing_question_is_refused_not_thrown_on()
    {
        ValidationResult result = new Ask.Validator().Validate(new Ask.Command(null!));

        Assert.False(result.IsValid);
        Assert.Equal("Вопрос пуст.", result.Errors[0].ErrorMessage);
    }

    [Theory]
    [InlineData("Почему небо голубое?")]
    [InlineData("  a  ")]
    public void A_question_with_text_passes(string text) =>
        Assert.True(new Ask.Validator().Validate(new Ask.Command(text)).IsValid);

    [Theory]
    [InlineData(0)]
    [InlineData(4)]
    [InlineData(-1)]
    [InlineData(int.MaxValue)]
    public void A_next_question_number_outside_one_to_three_is_refused(int n)
    {
        ValidationResult result = new AskNext.Validator().Validate(new AskNext.Command(1, n));

        Assert.False(result.IsValid);
        Assert.Equal("Следующих вопросов три: номер от 1 до 3.", result.Errors[0].ErrorMessage);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    public void A_next_question_number_from_one_to_three_passes(int n) =>
        Assert.True(new AskNext.Validator().Validate(new AskNext.Command(1, n)).IsValid);
}
