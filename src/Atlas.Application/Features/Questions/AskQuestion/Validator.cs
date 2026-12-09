using Atlas.Application.Common.Input;
using FluentValidation;
using Microsoft.Extensions.Options;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>
/// The question must not be longer than the setting allows, and must not be empty once the control characters and spaces are cleaned off.
/// </summary>
internal sealed class Validator : AbstractValidator<Command>
{
    /// <summary>Declares the rules for the question text.</summary>
    /// <param name="options">The settings of questions; the limit is read once, at the creation of the validator.</param>
    public Validator(IOptions<QuestionOptions> options)
    {
        int max = options.Value.MaxLength;
        // The length is checked on the text as it came, before the cleaning: 2000 spaces are "too long", not "empty" (spec B001, 9a).
        // A length from a setting is checked here and not by an attribute: attributes cannot read settings (backend standard, section 6).
        // Cleaning can empty a text that only looks full (control characters, spaces); the attributes of Request cannot see that (TD-09).
        RuleFor(c => c.Question)
            .Cascade(CascadeMode.Stop)
            .NotNull().WithMessage("Вопрос пуст.")
            .Must(text => text.Length <= max).WithMessage($"Вопрос длиннее {max} знаков.")
            .Must(text => HumanText.Clean(text, max).Length > 0).WithMessage("Вопрос пуст.");
    }
}
