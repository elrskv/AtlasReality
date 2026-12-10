using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Questions;
using FluentValidation.Results;
using Microsoft.Extensions.Options;
using Ask = Atlas.Application.Features.Questions.AskQuestion;
using AskNext = Atlas.Application.Features.Questions.AskNextQuestion;

namespace Atlas.Tests.Features;

/// <summary>The rules of the commands (TD-09): no database, no host, the validators alone.</summary>
public sealed class ValidatorTests
{
    private static Ask.Validator Questions(int max = QuestionOptions.DefaultMaxLength) =>
        new(Options.Create(new QuestionOptions { MaxLength = max }));

    // A rule names its message by a key and values, never by a text (ADR 0009): the first failure carries them in CustomState.
    private static void AssertMessage(ValidationResult result, string key, params object[] arguments)
    {
        Message message = Assert.IsType<Message>(result.Errors[0].CustomState);
        Assert.Equal(key, message.Key);
        Assert.Equal(arguments, message.Arguments);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(" \t\r\n ")]
    [InlineData("\u0001​")]
    public void A_question_empty_after_cleaning_is_refused(string text)
    {
        ValidationResult result = Questions().Validate(new Ask.Command(text));

        Assert.False(result.IsValid);
        AssertMessage(result, "invalid-input.detail.question-empty");
    }

    [Fact]
    public void A_missing_question_is_refused_not_thrown_on()
    {
        ValidationResult result = Questions().Validate(new Ask.Command(null!));

        Assert.False(result.IsValid);
        AssertMessage(result, "invalid-input.detail.question-empty");
    }

    [Fact]
    public void A_question_of_the_limit_passes_and_one_character_more_is_refused()
    {
        Assert.True(Questions(500).Validate(new Ask.Command(new string('я', 500))).IsValid);

        ValidationResult result = Questions(500).Validate(new Ask.Command(new string('я', 501)));

        Assert.False(result.IsValid);
        AssertMessage(result, "invalid-input.detail.question-too-long", 500);
    }

    [Fact]
    public void Length_is_checked_before_emptiness_on_the_text_as_it_came()
    {
        ValidationResult result = Questions(1000).Validate(new Ask.Command(new string(' ', 2000)));

        Assert.Single(result.Errors);
        AssertMessage(result, "invalid-input.detail.question-too-long", 1000);
    }

    [Fact]
    public void An_emoji_counts_as_two_like_string_length()
    {
        // string.Length, as the input box of the browser counts: 3 emoji are 6 (spec B001, clarification 9a).
        Assert.True(Questions(6).Validate(new Ask.Command("😀😀😀")).IsValid);
        Assert.False(Questions(5).Validate(new Ask.Command("😀😀😀")).IsValid);
    }

    [Fact]
    public void Without_any_configuration_the_question_limit_is_1000()
    {
        Assert.Equal(1000, QuestionOptions.DefaultMaxLength);
        Assert.Equal(QuestionOptions.DefaultMaxLength, new QuestionOptions().MaxLength);
    }

    [Theory]
    [InlineData("Почему небо голубое?")]
    [InlineData("  a  ")]
    public void A_question_with_text_passes(string text) =>
        Assert.True(Questions().Validate(new Ask.Command(text)).IsValid);

    [Theory]
    [InlineData(0)]
    [InlineData(4)]
    [InlineData(-1)]
    [InlineData(int.MaxValue)]
    public void A_next_question_number_outside_one_to_three_is_refused(int n)
    {
        ValidationResult result = new AskNext.Validator().Validate(new AskNext.Command(1, n));

        Assert.False(result.IsValid);
        AssertMessage(result, "invalid-input.detail.next-question-number");
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    public void A_next_question_number_from_one_to_three_passes(int n) =>
        Assert.True(new AskNext.Validator().Validate(new AskNext.Command(1, n)).IsValid);
}
